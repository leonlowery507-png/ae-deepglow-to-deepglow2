// ============================================================================
// Deep Glow -> Deep Glow 2 一键替换与改名面板（纯 ES3 / 兼容中文版 AE）
//
// 【默认内置行为】
//   - 范围：全工程所有合成
//   - 目标显示名称：固定为 "Deep Glow 2"
//   - 图层锁处理：自动临时解锁锁定图层并在完成后恢复锁定
//   - 触发方式：打开面板不会自动修改工程，点击「一键替换 + 改名」后执行
//   - 撤销支持：所有修改均包裹在单步 Undo Group 中，按 Ctrl+Z 可一键撤回
// ============================================================================

(function (thisObj) {
  var TARGET_EFFECT_NAME = "Deep Glow 2";

  // --------------------------------------------------------------------------
  // 1. 纯 ES3 工具函数与参数别名映射表
  // --------------------------------------------------------------------------
  var PARAM_ALIASES = {
    "radius": "radius",
    "半径": "radius",
    "glowradius": "radius",
    "曝光": "exposure",
    "曝光度": "exposure",
    "exposure": "exposure",
    "glowexposure": "exposure",
    "threshold": "threshold",
    "阈值": "threshold",
    "thresholdsmooth": "threshold_smooth",
    "thresholdsmoothing": "threshold_smooth",
    "阈值平滑": "threshold_smooth",
    "aspectratio": "aspect_ratio",
    "aspect": "aspect_ratio",
    "长宽比": "aspect_ratio",
    "宽高比": "aspect_ratio",
    "angle": "angle",
    "aspectangle": "angle",
    "角度": "angle",
    "gamma": "gamma",
    "gammacorrection": "gamma",
    "伽马": "gamma",
    "伽马校正": "gamma",
    "unmult": "unmult",
    "autounmult": "unmult",
    "去黑底": "unmult",
    "自动去黑底": "unmult",
    "dither": "dither",
    "dithering": "dither",
    "抖动": "dither",
    "quality": "quality",
    "downsamplequality": "quality",
    "质量": "quality",
    "tint": "tint_mode",
    "tintmode": "tint_mode",
    "着色": "tint_mode",
    "着色模式": "tint_mode",
    "tintcolor": "tint_color",
    "着色颜色": "tint_color",
    "tintstrength": "tint_strength",
    "tintopacity": "tint_strength",
    "着色强度": "tint_strength",
    "chromaticaberration": "ca_enable",
    "色差": "ca_enable",
    "castrength": "ca_strength",
    "chromaticaberrationstrength": "ca_strength",
    "色差强度": "ca_strength",
    "caangle": "ca_angle",
    "chromaticaberrationangle": "ca_angle",
    "色差角度": "ca_angle",
    "blendingmode": "blend_mode",
    "blendmode": "blend_mode",
    "compositemode": "blend_mode",
    "混合模式": "blend_mode",
    "合成模式": "blend_mode",
    "glowonly": "glow_only",
    "view": "glow_only",
    "output": "glow_only",
    "仅辉光": "glow_only",
    "input": "input_mode",
    "inputmode": "input_mode",
    "source": "input_mode",
    "输入模式": "input_mode"
  };

  function isArray(v) {
    return Object.prototype.toString.call(v) === "[object Array]";
  }

  function normalizeParamName(str) {
    if (!str) return "";
    var s = String(str).toLowerCase();
    s = s.replace(/[\s_\-\(\)\[\]\{\}:：\.]+/g, "");
    return s;
  }

  function getAliasKey(normStr) {
    if (!normStr) return "";
    if (PARAM_ALIASES.hasOwnProperty(normStr)) {
      return PARAM_ALIASES[normStr];
    }
    return "";
  }

  function cloneSimpleValue(val) {
    if (isArray(val)) {
      var arr = [];
      for (var i = 0; i < val.length; i++) {
        arr.push(cloneSimpleValue(val[i]));
      }
      return arr;
    }
    return val;
  }

  function cloneEaseArray(easeArr) {
    var out = [];
    if (!easeArr) return out;
    for (var i = 0; i < easeArr.length; i++) {
      out.push(new KeyframeEase(easeArr[i].speed, easeArr[i].influence));
    }
    return out;
  }

  function fitEaseArray(savedEase, targetLen) {
    if (!savedEase || savedEase.length === 0) {
      var defArr = [];
      for (var d = 0; d < targetLen; d++) {
        defArr.push(new KeyframeEase(0, 33.33));
      }
      return defArr;
    }
    var out = [];
    for (var i = 0; i < targetLen; i++) {
      var src = (i < savedEase.length) ? savedEase[i] : savedEase[0];
      var inf = src.influence;
      if (inf < 0.1) inf = 0.1;
      if (inf > 100) inf = 100;
      out.push(new KeyframeEase(src.speed, inf));
    }
    return out;
  }

  function isDeepGlow2Match(displayName, matchName) {
    var combined = ((displayName || "") + " " + (matchName || "")).toLowerCase();
    if (combined.indexOf("deep") === -1 || combined.indexOf("glow") === -1) {
      return false;
    }
    if (/deep\s*glow\s*2/i.test(combined) || /deepglow\s*2/i.test(combined)) {
      return true;
    }
    return combined.indexOf("2") !== -1;
  }

  function isOldDeepGlowEffect(effName, effMatchName, dg2MatchName) {
    if (dg2MatchName && effMatchName === dg2MatchName) {
      return false;
    }
    var combined = ((effName || "") + " " + (effMatchName || "")).toLowerCase();
    if (combined.indexOf("deep") === -1 || combined.indexOf("glow") === -1) {
      return false;
    }
    if (/deep\s*glow\s*2/i.test(combined) || /deepglow\s*2/i.test(combined)) {
      return false;
    }
    return true;
  }

  function isNumericPropType(pvt) {
    if (typeof PropertyValueType === "undefined") return false;
    return (
      pvt === PropertyValueType.OneD ||
      pvt === PropertyValueType.TwoD ||
      pvt === PropertyValueType.TwoD_SPATIAL ||
      pvt === PropertyValueType.ThreeD ||
      pvt === PropertyValueType.ThreeD_SPATIAL ||
      pvt === PropertyValueType.COLOR
    );
  }

  function isTypeCompatible(oldPvt, newPvt) {
    if (oldPvt === newPvt) return true;
    if (typeof PropertyValueType === "undefined") return false;
    if (
      (oldPvt === PropertyValueType.TwoD && newPvt === PropertyValueType.TwoD_SPATIAL) ||
      (oldPvt === PropertyValueType.TwoD_SPATIAL && newPvt === PropertyValueType.TwoD) ||
      (oldPvt === PropertyValueType.ThreeD && newPvt === PropertyValueType.ThreeD_SPATIAL) ||
      (oldPvt === PropertyValueType.ThreeD_SPATIAL && newPvt === PropertyValueType.ThreeD)
    ) {
      return true;
    }
    return isNumericPropType(oldPvt) && isNumericPropType(newPvt);
  }

  function clampValueForProp(val, targetProp) {
    if (typeof val === "number") {
      var v = val;
      try {
        if (targetProp.hasMin && v < targetProp.minValue) v = targetProp.minValue;
      } catch (e1) {}
      try {
        if (targetProp.hasMax && v > targetProp.maxValue) v = targetProp.maxValue;
      } catch (e2) {}
      return v;
    }
    return val;
  }

  function adjustValueDimensions(val, oldPvt, newPvt, targetProp) {
    var v = cloneSimpleValue(val);
    if (typeof PropertyValueType !== "undefined") {
      var curVal = null;
      try { curVal = targetProp.value; } catch (e) {}
      if (isArray(curVal)) {
        if (typeof v === "number") {
          var arr = [];
          for (var i = 0; i < curVal.length; i++) {
            arr.push(v);
          }
          return arr;
        }
        if (isArray(v) && v.length !== curVal.length) {
          var resized = [];
          for (var j = 0; j < curVal.length; j++) {
            resized.push(j < v.length ? v[j] : curVal[j]);
          }
          return resized;
        }
      } else if (typeof curVal === "number" && isArray(v) && v.length > 0) {
        return clampValueForProp(v[0], targetProp);
      }
    }
    return clampValueForProp(v, targetProp);
  }

  // 自动临时解锁锁定图层，并在操作结束后恢复原锁定状态
  function withUnlockedLayer(layer, fn) {
    var wasLocked = false;
    try { wasLocked = !!layer.locked; } catch (e) {}
    if (wasLocked) {
      layer.locked = false;
    }
    try {
      return fn();
    } finally {
      if (wasLocked) {
        try { layer.locked = true; } catch (eRestore) {}
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. 插件探测与全工程扫描
  // --------------------------------------------------------------------------
  function detectDeepGlow2Plugin() {
    var dg2MatchName = "";
    var dg2DisplayName = "";
    var glowInstalledList = [];
    for (var ei = 0; ei < app.effects.length; ei++) {
      var ef = app.effects[ei];
      var dn = ef.displayName ? String(ef.displayName) : "";
      var mn = ef.matchName ? String(ef.matchName) : "";
      var low = (dn + " " + mn).toLowerCase();
      if (low.indexOf("glow") !== -1) {
        glowInstalledList.push(dn + " (" + mn + ")");
      }
      if (!dg2MatchName && isDeepGlow2Match(dn, mn)) {
        dg2MatchName = mn;
        dg2DisplayName = dn;
      }
    }
    return {
      found: !!dg2MatchName,
      dg2MatchName: dg2MatchName,
      dg2DisplayName: dg2DisplayName,
      glowInstalledList: glowInstalledList
    };
  }

  function scanFullProject() {
    var proj = app.project;
    if (!proj || proj.numItems === 0) {
      return { ok: false, error: "当前 After Effects 未打开有效工程或工程为空。" };
    }

    var pluginInfo = detectDeepGlow2Plugin();
    var oldMatches = [];
    var dg2Effects = [];
    var dg2NeedRename = [];
    var layerRenameMatches = [];
    var compHitMap = {};
    var compHitCount = 0;

    for (var idx = 1; idx <= proj.numItems; idx++) {
      var item = proj.item(idx);
      if (!(item instanceof CompItem)) continue;

      for (var li = 1; li <= item.numLayers; li++) {
        var lyr = item.layer(li);
        var lyrName = lyr.name ? String(lyr.name) : "";
        if (/deep\s*glow/i.test(lyrName) && !/deep\s*glow\s*2/i.test(lyrName) && !/deepglow\s*2/i.test(lyrName)) {
          layerRenameMatches.push({
            comp: item,
            compName: item.name,
            layer: lyr,
            layerIndex: li,
            layerName: lyrName
          });
        }

        var parade = null;
        try { parade = lyr.property("ADBE Effect Parade"); } catch (eParade) {}
        if (!parade || parade.numProperties <= 0) continue;

        for (var fi = 1; fi <= parade.numProperties; fi++) {
          var eff = parade.property(fi);
          if (!eff) continue;
          var eName = eff.name ? String(eff.name) : "";
          var eMn = eff.matchName ? String(eff.matchName) : "";

          if (isOldDeepGlowEffect(eName, eMn, pluginInfo.dg2MatchName)) {
            oldMatches.push({
              comp: item,
              compName: item.name,
              layer: lyr,
              layerIndex: li,
              layerName: lyrName,
              effectIndex: fi,
              effectName: eName,
              effectMatchName: eMn,
              enabled: !!eff.enabled
            });
            if (!compHitMap[item.id]) {
              compHitMap[item.id] = true;
              compHitCount++;
            }
          } else if (
            (pluginInfo.dg2MatchName && eMn === pluginInfo.dg2MatchName) ||
            isDeepGlow2Match(eName, eMn)
          ) {
            var dg2Item = {
              comp: item,
              compName: item.name,
              layer: lyr,
              layerIndex: li,
              layerName: lyrName,
              effectIndex: fi,
              effectName: eName,
              effectMatchName: eMn
            };
            dg2Effects.push(dg2Item);
            if (eName !== TARGET_EFFECT_NAME) {
              dg2NeedRename.push(dg2Item);
            }
          }
        }
      }
    }

    return {
      ok: true,
      pluginInfo: pluginInfo,
      oldMatches: oldMatches,
      compHitCount: compHitCount,
      dg2Effects: dg2Effects,
      dg2NeedRename: dg2NeedRename,
      layerRenameMatches: layerRenameMatches
    };
  }

  // --------------------------------------------------------------------------
  // 3. 参数快照与无损迁移引擎
  // --------------------------------------------------------------------------
  function captureSingleProp(p) {
    var pvt = null;
    try { pvt = p.propertyValueType; } catch (e) { return null; }
    if (typeof PropertyValueType !== "undefined") {
      if (pvt === PropertyValueType.NO_VALUE || pvt === PropertyValueType.CUSTOM_VALUE) {
        return null;
      }
    }

    var nk = 0;
    try { nk = p.numKeys || 0; } catch (e1) {}
    var hasExpr = false;
    var exprStr = "";
    try {
      if (p.expressionEnabled && p.expression && p.expression.length > 0) {
        hasExpr = true;
        exprStr = String(p.expression);
      }
    } catch (e2) {}

    var staticVal = null;
    if (nk === 0) {
      try { staticVal = cloneSimpleValue(p.value); } catch (e3) { return null; }
    }

    var keys = [];
    var isSpatial = false;
    try { isSpatial = !!p.isSpatial; } catch (e4) {}

    for (var k = 1; k <= nk; k++) {
      var kt = 0;
      var kv = null;
      try {
        kt = p.keyTime(k);
        kv = cloneSimpleValue(p.keyValue(k));
      } catch (e5) { continue; }
      var inType = null;
      var outType = null;
      var inEase = [];
      var outEase = [];
      try {
        inType = p.keyInInterpolationType(k);
        outType = p.keyOutInterpolationType(k);
      } catch (e6) {}
      try {
        inEase = cloneEaseArray(p.keyInTemporalEase(k));
        outEase = cloneEaseArray(p.keyOutTemporalEase(k));
      } catch (e7) {}

      var keyObj = {
        time: kt,
        value: kv,
        inType: inType,
        outType: outType,
        inEase: inEase,
        outEase: outEase
      };
      if (isSpatial) {
        try {
          keyObj.inSpatialTangent = cloneSimpleValue(p.keyInSpatialTangent(k));
          keyObj.outSpatialTangent = cloneSimpleValue(p.keyOutSpatialTangent(k));
        } catch (e8) {}
      }
      keys.push(keyObj);
    }

    var norm = normalizeParamName(p.name);
    return {
      name: p.name ? String(p.name) : "",
      matchName: p.matchName ? String(p.matchName) : "",
      normKey: norm,
      aliasKey: getAliasKey(norm),
      propertyValueType: pvt,
      value: staticVal,
      hasExpr: hasExpr,
      expression: exprStr,
      isSpatial: isSpatial,
      keys: keys
    };
  }

  function readEffectSnapshot(eff) {
    var snap = {
      name: eff.name ? String(eff.name) : "Deep Glow",
      matchName: eff.matchName ? String(eff.matchName) : "",
      enabled: !!eff.enabled,
      effectOpacity: null,
      props: []
    };

    try {
      var opProp = eff.property("ADBE Effect Opacity");
      if (opProp && opProp.propertyType === PropertyType.PROPERTY) {
        var opKeys = opProp.numKeys || 0;
        var opExpr = !!(opProp.expressionEnabled && opProp.expression);
        var opVal = opProp.value;
        if (opKeys > 0 || opExpr || (typeof opVal === "number" && Math.abs(opVal - 100) > 0.01)) {
          snap.effectOpacity = captureSingleProp(opProp);
        }
      }
    } catch (eOp) {}

    for (var i = 1; i <= eff.numProperties; i++) {
      var p = eff.property(i);
      if (!p) continue;
      if (p.matchName === "ADBE Effect Opacity") continue;
      if (p.propertyType !== PropertyType.PROPERTY) continue;

      var captured = captureSingleProp(p);
      if (captured) {
        snap.props.push(captured);
      }
    }
    return snap;
  }

  function buildTargetPropIndex(newEff) {
    var exactMap = {};
    var aliasMap = {};
    var usedIndices = {};

    for (var i = 1; i <= newEff.numProperties; i++) {
      var p = newEff.property(i);
      if (!p || p.propertyType !== PropertyType.PROPERTY) continue;
      if (p.matchName === "ADBE Effect Opacity") continue;
      var pvt = null;
      try { pvt = p.propertyValueType; } catch (e) { continue; }
      if (typeof PropertyValueType !== "undefined") {
        if (pvt === PropertyValueType.NO_VALUE || pvt === PropertyValueType.CUSTOM_VALUE) continue;
      }

      var norm = normalizeParamName(p.name);
      var entry = { propIndex: i, propertyValueType: pvt, name: String(p.name) };
      if (norm && !exactMap[norm]) {
        exactMap[norm] = entry;
      }
      var ak = getAliasKey(norm);
      if (ak && !aliasMap[ak]) {
        aliasMap[ak] = entry;
      }
    }

    return {
      exactMap: exactMap,
      aliasMap: aliasMap,
      usedIndices: usedIndices
    };
  }

  function applyPropSnapshot(src, targetProp, stats) {
    var written = false;

    if (src.keys.length > 0) {
      var canTimeVary = true;
      try { canTimeVary = !!targetProp.canVaryOverTime; } catch (eV) {}

      if (canTimeVary) {
        for (var k = 0; k < src.keys.length; k++) {
          var kObj = src.keys[k];
          var adjVal = adjustValueDimensions(kObj.value, src.propertyValueType, targetProp.propertyValueType, targetProp);
          targetProp.setValueAtTime(kObj.time, adjVal);
          stats.migratedKeyframes++;
          written = true;
        }
        var actualKeys = 0;
        try { actualKeys = targetProp.numKeys || 0; } catch (eN) {}
        for (var ki = 1; ki <= actualKeys && ki <= src.keys.length; ki++) {
          var ks = src.keys[ki - 1];
          try {
            if (ks.inEase && ks.inEase.length > 0 && ks.outEase && ks.outEase.length > 0) {
              var curInLen = targetProp.keyInTemporalEase(ki).length;
              var curOutLen = targetProp.keyOutTemporalEase(ki).length;
              targetProp.setTemporalEaseAtKey(
                ki,
                fitEaseArray(ks.inEase, curInLen),
                fitEaseArray(ks.outEase, curOutLen)
              );
            }
          } catch (eEase) {}
          try {
            if (ks.inType !== null && ks.outType !== null) {
              targetProp.setInterpolationTypeAtKey(ki, ks.inType, ks.outType);
            }
          } catch (eInterp) {}
          try {
            if (src.isSpatial && targetProp.isSpatial && ks.inSpatialTangent && ks.outSpatialTangent) {
              targetProp.setSpatialTangentsAtKey(ki, ks.inSpatialTangent, ks.outSpatialTangent);
            }
          } catch (eSpat) {}
        }
      } else {
        var fallbackVal = adjustValueDimensions(src.keys[0].value, src.propertyValueType, targetProp.propertyValueType, targetProp);
        targetProp.setValue(fallbackVal);
        written = true;
      }
    } else if (src.value !== null && typeof src.value !== "undefined") {
      var staticAdj = adjustValueDimensions(src.value, src.propertyValueType, targetProp.propertyValueType, targetProp);
      targetProp.setValue(staticAdj);
      written = true;
    }

    if (src.hasExpr && src.expression) {
      try {
        if (targetProp.canSetExpression) {
          targetProp.expression = src.expression;
          targetProp.expressionEnabled = true;
          stats.migratedExpressions++;
          written = true;
        }
      } catch (eExpr) {}
    }

    if (written) {
      stats.migratedParams++;
    }
  }

  function renameDg2EffectsInProject(dg2MatchName, stats) {
    var proj = app.project;

    for (var idx = 1; idx <= proj.numItems; idx++) {
      var item = proj.item(idx);
      if (!(item instanceof CompItem)) continue;

      for (var li = 1; li <= item.numLayers; li++) {
        var lyr = item.layer(li);
        var parade = null;
        try { parade = lyr.property("ADBE Effect Parade"); } catch (eP) {}
        if (!parade || parade.numProperties <= 0) continue;

        for (var fi = 1; fi <= parade.numProperties; fi++) {
          var eff = parade.property(fi);
          if (!eff) continue;
          var eName = eff.name ? String(eff.name) : "";
          var eMn = eff.matchName ? String(eff.matchName) : "";
          var isDg2 = (dg2MatchName && eMn === dg2MatchName) || isDeepGlow2Match(eName, eMn);
          if (!isDg2 || eName === TARGET_EFFECT_NAME) continue;

          try {
            withUnlockedLayer(lyr, function () {
              var liveParade = lyr.property("ADBE Effect Parade");
              var liveEff = liveParade.property(fi);
              var beforeName = liveEff.name ? String(liveEff.name) : "";
              liveEff.name = TARGET_EFFECT_NAME;
              var afterName = liveEff.name ? String(liveEff.name) : "";
              if (afterName === TARGET_EFFECT_NAME || afterName.indexOf(TARGET_EFFECT_NAME) === 0) {
                stats.renamedEffects++;
              } else {
                stats.renameErrors.push("[" + item.name + " > " + lyr.name + " > #" + fi + "] 改名未生效：\"" + beforeName + "\" -> \"" + afterName + "\"");
              }
            });
          } catch (eRen) {
            stats.renameErrors.push("[" + item.name + " > " + lyr.name + " > #" + fi + "] " + String(eRen));
          }
        }
      }
    }
  }

  function renameLayersInProject(stats) {
    var proj = app.project;

    for (var idx = 1; idx <= proj.numItems; idx++) {
      var item = proj.item(idx);
      if (!(item instanceof CompItem)) continue;

      for (var li = 1; li <= item.numLayers; li++) {
        var lyr = item.layer(li);
        var oldLyrName = lyr.name ? String(lyr.name) : "";
        if (!/deep\s*glow/i.test(oldLyrName) || /deep\s*glow\s*2/i.test(oldLyrName) || /deepglow\s*2/i.test(oldLyrName)) {
          continue;
        }
        var nextLyrName = oldLyrName.replace(/deep\s*glow/ig, TARGET_EFFECT_NAME);
        if (nextLyrName === oldLyrName) continue;

        try {
          withUnlockedLayer(lyr, function () {
            lyr.name = nextLyrName;
            if (lyr.name === nextLyrName) {
              stats.renamedLayers++;
            } else {
              stats.renameErrors.push("[图层 " + item.name + " > #" + li + "] 改名后回读为 \"" + lyr.name + "\"");
            }
          });
        } catch (eLyr) {
          stats.renameErrors.push("[图层 " + item.name + " > " + oldLyrName + "] " + String(eLyr));
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. 构建极简 ScriptUI 可停靠 / 浮动面板（打开不自动执行）
  // --------------------------------------------------------------------------
  function buildUI(hostObj) {
    var win = (hostObj instanceof Panel)
      ? hostObj
      : new Window("palette", "Deep Glow 2 一键迁移", undefined, { resizeable: true });

    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 8;
    win.margins = 12;

    var infoPanel = win.add("panel", undefined, "状态");
    infoPanel.orientation = "column";
    infoPanel.alignChildren = ["fill", "top"];
    infoPanel.margins = 10;
    infoPanel.spacing = 4;
    var stPlugin = infoPanel.add("statictext", undefined, "插件：等待执行（打开面板不会自动修改工程）");
    var stSummary = infoPanel.add("statictext", undefined, "结果：点击下方按钮处理全工程");

    var optPanel = win.add("panel", undefined, "选项");
    optPanel.orientation = "column";
    optPanel.alignChildren = ["left", "top"];
    optPanel.margins = 10;
    optPanel.spacing = 6;
    var cbKeepOld = optPanel.add("checkbox", undefined, "替换时保留旧 Deep Glow（仅关闭眼睛）");
    cbKeepOld.value = false;
    var cbRenameLayers = optPanel.add("checkbox", undefined, "同时将图层名中的 \"Deep Glow\" 改为 \"Deep Glow 2\"");
    cbRenameLayers.value = false;

    var btnRun = win.add("button", undefined, "一键替换 + 改名");
    btnRun.alignment = ["fill", "top"];
    btnRun.preferredSize = [220, 30];

    var logPanel = win.add("panel", undefined, "执行日志");
    logPanel.orientation = "column";
    logPanel.alignChildren = ["fill", "fill"];
    logPanel.alignment = ["fill", "fill"];
    logPanel.margins = 10;
    var etLog = logPanel.add("edittext", undefined, "", { multiline: true, readonly: true, scrolling: true });
    etLog.preferredSize = [300, 160];
    etLog.alignment = ["fill", "fill"];

    function logLine(msg) {
      var cur = etLog.text ? (etLog.text + "\r\n") : "";
      etLog.text = cur + msg;
    }

    function resetLog(title) {
      etLog.text = title ? (title + "\r\n----------------------------------------") : "";
    }

    function updateSummaryUI(res, extraText) {
      if (!res.ok) {
        stPlugin.text = "插件：未就绪";
        stSummary.text = res.error;
        return;
      }
      var pi = res.pluginInfo;
      stPlugin.text = pi.found
        ? ("插件：" + pi.dg2DisplayName + " [" + pi.dg2MatchName + "]")
        : "插件：未检测到 Deep Glow 2";
      stSummary.text = extraText || (
        "旧版: " + res.oldMatches.length +
        " | 已有 DG2: " + res.dg2Effects.length +
        " | 待改名: " + res.dg2NeedRename.length
      );
    }

    resetLog("已就绪（范围：全工程 | 目标名：Deep Glow 2 | 自动临时解锁）。\r\n点击「一键替换 + 改名」开始执行。");

    btnRun.onClick = function () {
      try {
        resetLog("[开始执行：全工程替换 + 改名为 Deep Glow 2]");
        var res = scanFullProject();
        if (!res.ok) {
          updateSummaryUI(res);
          logLine("错误：" + res.error);
          return;
        }
        if (!res.pluginInfo.found) {
          updateSummaryUI(res);
          logLine("错误：未在本机 AE 中检测到 Deep Glow 2 插件！");
          if (res.pluginInfo.glowInstalledList.length > 0) {
            logLine("当前 Glow 插件：" + res.pluginInfo.glowInstalledList.slice(0, 10).join(" | "));
          }
          alert("未检测到 Deep Glow 2 插件，无法执行替换。");
          return;
        }

        logLine("目标插件：" + res.pluginInfo.dg2DisplayName + " [" + res.pluginInfo.dg2MatchName + "]");
        logLine("扫描结果：旧版待替换 " + res.oldMatches.length + " 个 | 已有 DG2 " + res.dg2Effects.length + " 个（待改名 " + res.dg2NeedRename.length + " 个）");

        var needLayerRename = !!(cbRenameLayers.value && res.layerRenameMatches.length > 0);
        if (res.oldMatches.length === 0 && res.dg2NeedRename.length === 0 && !needLayerRename) {
          updateSummaryUI(res);
          logLine("无需修改：全工程所有效果均已是 Deep Glow 2 且名称已正确。");
          return;
        }

        // 按同图层 effectIndex 降序排序，避免多个效果索引错位
        var targetMatches = res.oldMatches.slice(0);
        targetMatches.sort(function (a, b) {
          if (a.comp.id !== b.comp.id) return a.comp.id - b.comp.id;
          if (a.layerIndex !== b.layerIndex) return a.layerIndex - b.layerIndex;
          return b.effectIndex - a.effectIndex;
        });

        var stats = {
          replaced: 0,
          failed: 0,
          migratedParams: 0,
          migratedKeyframes: 0,
          migratedExpressions: 0,
          renamedEffects: 0,
          renamedLayers: 0,
          skippedParamNames: [],
          skippedParamMap: {},
          errors: [],
          renameErrors: []
        };

        function addSkippedParam(name) {
          if (!name) return;
          if (!stats.skippedParamMap[name]) {
            stats.skippedParamMap[name] = true;
            stats.skippedParamNames.push(name);
          }
        }

        app.beginUndoGroup("一键替换并重命名 Deep Glow 2");
        try {
          // 第 1 阶段：替换所有旧版 Deep Glow 1
          for (var i = 0; i < targetMatches.length; i++) {
            var item = targetMatches[i];
            try {
              withUnlockedLayer(item.layer, function () {
                var parade = item.layer.property("ADBE Effect Parade");
                if (!parade) throw new Error("无法访问图层效果组");
                var oldEff = parade.property(item.effectIndex);
                if (!oldEff) throw new Error("旧效果索引失效 (#" + item.effectIndex + ")");

                var snap = readEffectSnapshot(oldEff);
                var added = parade.addProperty(res.pluginInfo.dg2MatchName);
                if (!added) throw new Error("addProperty 返回空");
                added.moveTo(item.effectIndex);

                var newEff = parade.property(item.effectIndex);
                if (!newEff) throw new Error("无法获取移动后的新效果 #" + item.effectIndex);

                try { newEff.enabled = snap.enabled; } catch (eEn) {}
                try { newEff.name = TARGET_EFFECT_NAME; } catch (eNm) {}

                var targetIdx = buildTargetPropIndex(newEff);
                for (var pIdx = 0; pIdx < snap.props.length; pIdx++) {
                  var srcP = snap.props[pIdx];
                  var matchEntry = null;
                  if (srcP.normKey && targetIdx.exactMap[srcP.normKey]) {
                    matchEntry = targetIdx.exactMap[srcP.normKey];
                  } else if (srcP.aliasKey && targetIdx.aliasMap[srcP.aliasKey]) {
                    matchEntry = targetIdx.aliasMap[srcP.aliasKey];
                  }

                  if (!matchEntry || targetIdx.usedIndices[matchEntry.propIndex]) {
                    addSkippedParam(srcP.name);
                    continue;
                  }
                  if (!isTypeCompatible(srcP.propertyValueType, matchEntry.propertyValueType)) {
                    addSkippedParam(srcP.name + " (类型不兼容)");
                    continue;
                  }

                  var dstProp = newEff.property(matchEntry.propIndex);
                  if (!dstProp) {
                    addSkippedParam(srcP.name);
                    continue;
                  }
                  try {
                    applyPropSnapshot(srcP, dstProp, stats);
                    targetIdx.usedIndices[matchEntry.propIndex] = true;
                  } catch (eApply) {
                    addSkippedParam(srcP.name + " (写入异常)");
                  }
                }

                if (snap.effectOpacity) {
                  try {
                    var dstOp = newEff.property("ADBE Effect Opacity");
                    if (dstOp) applyPropSnapshot(snap.effectOpacity, dstOp, stats);
                  } catch (eOpW) {}
                }

                var oldAfterMove = parade.property(item.effectIndex + 1);
                if (oldAfterMove && oldAfterMove.matchName === snap.matchName) {
                  if (cbKeepOld.value) {
                    try { oldAfterMove.enabled = false; } catch (eDis) {}
                  } else {
                    oldAfterMove.remove();
                  }
                }
                stats.replaced++;
              });
            } catch (eItem) {
              stats.failed++;
              if (stats.errors.length < 10) {
                stats.errors.push("[" + item.compName + " > " + item.layerName + " > #" + item.effectIndex + "] " + String(eItem));
              }
            }
          }

          // 第 2 阶段：统一将所有 Deep Glow 2 效果名设为 "Deep Glow 2" 并回读校验
          renameDg2EffectsInProject(res.pluginInfo.dg2MatchName, stats);

          // 第 3 阶段：可选同步修改图层名
          if (cbRenameLayers.value) {
            renameLayersInProject(stats);
          }
        } finally {
          app.endUndoGroup();
        }

        var postScan = scanFullProject();
        var summaryMsg = "替换: " + stats.replaced +
          " | 改名: " + stats.renamedEffects +
          " | 剩余旧版: " + (postScan.ok ? postScan.oldMatches.length : "?");
        updateSummaryUI(postScan, summaryMsg);

        logLine("替换旧版：成功 " + stats.replaced + " 个 | 失败 " + stats.failed + " 个");
        logLine("迁移详情：参数 " + stats.migratedParams + " 项 | 关键帧 " + stats.migratedKeyframes + " 个 | 表达式 " + stats.migratedExpressions + " 条");
        logLine("效果重命名（已回读校验）：成功 " + stats.renamedEffects + " 个 -> \"Deep Glow 2\"");
        if (cbRenameLayers.value) {
          logLine("图层重命名：成功 " + stats.renamedLayers + " 个");
        }
        if (stats.skippedParamNames.length > 0) {
          logLine("跳过版本差异参数：" + stats.skippedParamNames.slice(0, 12).join(", "));
        }
        if (stats.errors.length > 0) {
          logLine("替换错误明细：");
          for (var e1 = 0; e1 < stats.errors.length; e1++) logLine("  - " + stats.errors[e1]);
        }
        if (stats.renameErrors.length > 0) {
          logLine("改名错误/回读不一致明细：");
          for (var e2 = 0; e2 < stats.renameErrors.length; e2++) logLine("  - " + stats.renameErrors[e2]);
        }
        logLine("提示：如需还原，在 AE 按 Ctrl+Z 即可一键撤回。");
      } catch (eRun) {
        logLine("执行异常：" + String(eRun));
      }
    };

    win.onResizing = win.onResize = function () {
      try { this.layout.resize(); } catch (e) {}
    };

    if (win instanceof Window) {
      win.center();
      win.show();
    } else {
      win.layout.layout(true);
    }
  }

  try {
    buildUI(thisObj);
  } catch (globalErr) {
    alert("Deep Glow 2 迁移面板初始化失败（第 " + (globalErr.line || "?") + " 行）：\n" + String(globalErr));
  }
})(this);
