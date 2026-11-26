// ============================================================================
// Deep Glow -> Deep Glow 2 一键替换与改名面板（纯 ES3 / 兼容中文版 AE / 高性能版）
//
// 【默认内置行为】
//   - 范围：全工程所有合成（单遍扫描）
//   - 目标显示名称：固定为 "Deep Glow 2"
//   - 图层锁处理：按图层合并，自动临时解锁并在完成后恢复锁定
//   - 性能优化：O(N) 缓存 app.effects、模板元数据缓存、默认值 Diff 跳过、批量关键帧写入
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
    "仅辉光": "glow_only",
    "input": "input_mode",
    "inputmode": "input_mode",
    "source": "input_mode",
    "输入模式": "input_mode"
  };

  var IGNORED_PARAM_KEYS = {
    "version": true,
    "vendor": true,
    "renderer": true,
    "shaderversion": true,
    "about": true
  };

  var cachedPluginInfo = null;

  function isArray(v) {
    return Object.prototype.toString.call(v) === "[object Array]";
  }

  function normalizeParamName(str) {
    if (!str) return "";
    var s = String(str).toLowerCase();
    s = s.replace(/[\s_\-\(\)\[\]\{\}:：\.]+/g, "");
    return s;
  }

  function isIgnoredParamNorm(normStr) {
    if (!normStr) return true;
    return !!IGNORED_PARAM_KEYS[normStr];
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

  function valuesAlmostEqual(a, b, tol) {
    var eps = (typeof tol === "number") ? tol : 0.0001;
    if (typeof a === "number" && typeof b === "number") {
      return Math.abs(a - b) <= eps;
    }
    if (isArray(a) && isArray(b)) {
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        if (typeof a[i] === "number" && typeof b[i] === "number") {
          if (Math.abs(a[i] - b[i]) > eps) return false;
        } else if (a[i] !== b[i]) {
          return false;
        }
      }
      return true;
    }
    return a === b;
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
    if (matchName === "PEDG") return false;
    if (matchName === "PEDG2") return true;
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
    if (effMatchName === "PEDG2") {
      return false;
    }
    if (effMatchName === "PEDG") {
      return true;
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

  function clampNumberWithMeta(val, dstMeta) {
    if (typeof val !== "number") return val;
    var v = val;
    if (dstMeta.hasMin && v < dstMeta.minValue) {
      v = dstMeta.minValue;
    }
    if (dstMeta.hasMax && v > dstMeta.maxValue) {
      v = dstMeta.maxValue;
    }
    return v;
  }

  function adjustValueDimensionsWithMeta(val, dstMeta) {
    var v = cloneSimpleValue(val);
    if (dstMeta.isDefaultArray) {
      var defArr = dstMeta.defaultVal;
      var dimLen = dstMeta.dimLen;
      if (typeof v === "number") {
        var arr = [];
        for (var i = 0; i < dimLen; i++) {
          arr.push(v);
        }
        return arr;
      }
      if (isArray(v) && v.length !== dimLen) {
        var resized = [];
        for (var j = 0; j < dimLen; j++) {
          resized.push(j < v.length ? v[j] : defArr[j]);
        }
        return resized;
      }
      return v;
    }
    if (dstMeta.isDefaultNumber) {
      if (isArray(v) && v.length > 0) {
        return clampNumberWithMeta(v[0], dstMeta);
      }
      return clampNumberWithMeta(v, dstMeta);
    }
    return v;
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
  // 2. 高性能插件探测（缓存 app.effects 避免 O(N^2)）与单遍全工程扫描
  // --------------------------------------------------------------------------
  function detectDeepGlow2Plugin(forceRefresh) {
    if (!forceRefresh && cachedPluginInfo && cachedPluginInfo.found) {
      return cachedPluginInfo;
    }

    // 仅跨 Bridge 读取一次 app.effects 与 length，避免循环内重枚举全机插件
    var allEffects = app.effects;
    var len = allEffects ? allEffects.length : 0;
    var dg2MatchName = "";
    var dg2DisplayName = "";

    for (var ei = 0; ei < len; ei++) {
      var ef = allEffects[ei];
      var mn = ef.matchName ? String(ef.matchName) : "";
      if (mn === "PEDG2") {
        dg2MatchName = mn;
        dg2DisplayName = ef.displayName ? String(ef.displayName) : "Deep Glow 2";
        break;
      }
      var dn = ef.displayName ? String(ef.displayName) : "";
      if (isDeepGlow2Match(dn, mn)) {
        dg2MatchName = mn;
        dg2DisplayName = dn;
        break;
      }
    }

    var glowInstalledList = [];
    if (!dg2MatchName) {
      for (var gi = 0; gi < len; gi++) {
        var gef = allEffects[gi];
        var gdn = gef.displayName ? String(gef.displayName) : "";
        var gmn = gef.matchName ? String(gef.matchName) : "";
        if ((gdn + " " + gmn).toLowerCase().indexOf("glow") !== -1) {
          glowInstalledList.push(gdn + " (" + gmn + ")");
        }
      }
    }

    cachedPluginInfo = {
      found: !!dg2MatchName,
      dg2MatchName: dg2MatchName,
      dg2DisplayName: dg2DisplayName,
      glowInstalledList: glowInstalledList
    };
    return cachedPluginInfo;
  }

  function scanFullProject(pluginInfo) {
    var proj = app.project;
    if (!proj || proj.numItems === 0) {
      return { ok: false, error: "当前 After Effects 未打开有效工程或工程为空。" };
    }

    var layerTasks = [];
    var totalOldCount = 0;
    var totalDg2Count = 0;
    var totalDg2NeedRenameCount = 0;
    var totalLayerRenameCount = 0;
    var compHitMap = {};
    var compHitCount = 0;
    var dg2Mn = pluginInfo.dg2MatchName;

    for (var idx = 1; idx <= proj.numItems; idx++) {
      var item = proj.item(idx);
      if (!(item instanceof CompItem)) continue;

      for (var li = 1; li <= item.numLayers; li++) {
        var lyr = item.layer(li);
        var lyrName = lyr.name ? String(lyr.name) : "";
        var needLayerRename = (
          /deep\s*glow/i.test(lyrName) &&
          !/deep\s*glow\s*2/i.test(lyrName) &&
          !/deepglow\s*2/i.test(lyrName)
        );
        if (needLayerRename) {
          totalLayerRenameCount++;
        }

        var oldIndices = [];
        var hasDg2NeedRename = false;
        var parade = null;
        try { parade = lyr.property("ADBE Effect Parade"); } catch (eParade) {}

        if (parade && parade.numProperties > 0) {
          var pCount = parade.numProperties;
          for (var fi = 1; fi <= pCount; fi++) {
            var eff = parade.property(fi);
            if (!eff) continue;
            var eName = eff.name ? String(eff.name) : "";
            var eMn = eff.matchName ? String(eff.matchName) : "";

            if (isOldDeepGlowEffect(eName, eMn, dg2Mn)) {
              oldIndices.push(fi);
              totalOldCount++;
              if (!compHitMap[item.id]) {
                compHitMap[item.id] = true;
                compHitCount++;
              }
            } else if ((dg2Mn && eMn === dg2Mn) || isDeepGlow2Match(eName, eMn)) {
              totalDg2Count++;
              if (eName !== TARGET_EFFECT_NAME) {
                hasDg2NeedRename = true;
                totalDg2NeedRenameCount++;
              }
            }
          }
        }

        if (oldIndices.length > 0 || hasDg2NeedRename || needLayerRename) {
          layerTasks.push({
            comp: item,
            compName: item.name,
            layer: lyr,
            layerIndex: li,
            layerName: lyrName,
            oldIndices: oldIndices,
            hasDg2NeedRename: hasDg2NeedRename,
            needLayerRename: needLayerRename
          });
        }
      }
    }

    return {
      ok: true,
      pluginInfo: pluginInfo,
      layerTasks: layerTasks,
      totalOldCount: totalOldCount,
      totalDg2Count: totalDg2Count,
      totalDg2NeedRenameCount: totalDg2NeedRenameCount,
      totalLayerRenameCount: totalLayerRenameCount,
      compHitCount: compHitCount
    };
  }

  // --------------------------------------------------------------------------
  // 3. 模板元数据缓存、源效果映射缓存与默认值 Diff 迁移引擎
  // --------------------------------------------------------------------------
  function isUnsupportedOrLinkPropType(pvt) {
    if (typeof PropertyValueType === "undefined") return false;
    return (
      pvt === PropertyValueType.NO_VALUE ||
      pvt === PropertyValueType.CUSTOM_VALUE ||
      pvt === PropertyValueType.LAYER_INDEX ||
      pvt === PropertyValueType.MASK_INDEX
    );
  }

  function buildTargetTemplate(newEff) {
    var exactMap = {};
    var aliasMap = {};
    var pCount = newEff.numProperties;

    for (var i = 1; i <= pCount; i++) {
      var p = newEff.property(i);
      if (!p || p.propertyType !== PropertyType.PROPERTY) continue;
      if (p.matchName === "ADBE Effect Opacity") continue;

      var pvt = null;
      try { pvt = p.propertyValueType; } catch (e) { continue; }
      if (isUnsupportedOrLinkPropType(pvt)) continue;

      var pName = p.name ? String(p.name) : "";
      var norm = normalizeParamName(pName);
      if (isIgnoredParamNorm(norm)) continue;

      var defVal = null;
      var hasDefault = false;
      try {
        defVal = cloneSimpleValue(p.value);
        hasDefault = (defVal !== null && typeof defVal !== "undefined");
      } catch (eVal) {}

      var hasMin = false;
      var minVal = 0;
      var hasMax = false;
      var maxVal = 0;
      try {
        if (p.hasMin) {
          hasMin = true;
          minVal = p.minValue;
        }
      } catch (eMin) {}
      try {
        if (p.hasMax) {
          hasMax = true;
          maxVal = p.maxValue;
        }
      } catch (eMax) {}

      var canVaryOverTime = true;
      var canSetExpression = false;
      var isSpatial = false;
      try { canVaryOverTime = !!p.canVaryOverTime; } catch (eV) {}
      try { canSetExpression = !!p.canSetExpression; } catch (eE) {}
      try { isSpatial = !!p.isSpatial; } catch (eS) {}

      var defIsArray = isArray(defVal);
      var entry = {
        propIndex: i,
        name: pName,
        normKey: norm,
        aliasKey: getAliasKey(norm),
        propertyValueType: pvt,
        hasDefault: hasDefault,
        defaultVal: defVal,
        isDefaultArray: defIsArray,
        dimLen: defIsArray ? defVal.length : 0,
        isDefaultNumber: (typeof defVal === "number"),
        hasMin: hasMin,
        minValue: minVal,
        hasMax: hasMax,
        maxValue: maxVal,
        canVaryOverTime: canVaryOverTime,
        canSetExpression: canSetExpression,
        isSpatial: isSpatial
      };

      if (norm && !exactMap[norm]) {
        exactMap[norm] = entry;
      }
      if (entry.aliasKey && !aliasMap[entry.aliasKey]) {
        aliasMap[entry.aliasKey] = entry;
      }
    }

    return {
      exactMap: exactMap,
      aliasMap: aliasMap
    };
  }

  function buildOpacityMeta(eff) {
    var hasMin = true;
    var minVal = 0;
    var hasMax = true;
    var maxVal = 100;
    try {
      var op = eff.property("ADBE Effect Opacity");
      if (op) {
        if (op.hasMin) minVal = op.minValue;
        if (op.hasMax) maxVal = op.maxValue;
      }
    } catch (e) {}
    return {
      propIndex: -1,
      name: "ADBE Effect Opacity",
      hasDefault: true,
      defaultVal: 100,
      isDefaultArray: false,
      dimLen: 0,
      isDefaultNumber: true,
      hasMin: hasMin,
      minValue: minVal,
      hasMax: hasMax,
      maxValue: maxVal,
      canVaryOverTime: true,
      canSetExpression: true,
      isSpatial: false
    };
  }

  function getOrBuildSourcePlan(oldEff, targetTemplate, planCache) {
    var mn = oldEff.matchName ? String(oldEff.matchName) : "";
    var pCount = oldEff.numProperties;
    var cacheKey = mn + "#" + pCount;
    if (planCache[cacheKey]) {
      return planCache[cacheKey];
    }

    var mappings = [];
    var skippedNames = [];
    var usedTargetIndices = {};

    for (var i = 1; i <= pCount; i++) {
      var p = oldEff.property(i);
      if (!p || p.propertyType !== PropertyType.PROPERTY) continue;
      if (p.matchName === "ADBE Effect Opacity") continue;

      var pvt = null;
      try { pvt = p.propertyValueType; } catch (e) { continue; }
      if (isUnsupportedOrLinkPropType(pvt)) continue;

      var pName = p.name ? String(p.name) : "";
      var norm = normalizeParamName(pName);
      if (isIgnoredParamNorm(norm)) continue;

      var ak = getAliasKey(norm);
      var matchEntry = null;
      if (norm && targetTemplate.exactMap[norm]) {
        matchEntry = targetTemplate.exactMap[norm];
      } else if (ak && targetTemplate.aliasMap[ak]) {
        matchEntry = targetTemplate.aliasMap[ak];
      }

      if (!matchEntry || usedTargetIndices[matchEntry.propIndex]) {
        skippedNames.push(pName);
        continue;
      }
      if (!isTypeCompatible(pvt, matchEntry.propertyValueType)) {
        skippedNames.push(pName + " (类型不兼容)");
        continue;
      }

      usedTargetIndices[matchEntry.propIndex] = true;
      mappings.push({
        oldIdx: i,
        name: pName,
        oldPvt: pvt,
        dstMeta: matchEntry
      });
    }

    var plan = {
      mappings: mappings,
      skippedNames: skippedNames
    };
    planCache[cacheKey] = plan;
    return plan;
  }

  function captureSinglePropFast(p, pvt, propName) {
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
    if (nk > 0) {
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
    }

    return {
      name: propName,
      propertyValueType: pvt,
      value: staticVal,
      hasExpr: hasExpr,
      expression: exprStr,
      isSpatial: isSpatial,
      keys: keys
    };
  }

  function readEffectRawSnapshot(oldEff) {
    var pCount = oldEff.numProperties;
    var snap = {
      name: oldEff.name ? String(oldEff.name) : "Deep Glow",
      matchName: oldEff.matchName ? String(oldEff.matchName) : "",
      propCount: pCount,
      enabled: !!oldEff.enabled,
      effectOpacity: null,
      rawItems: []
    };

    try {
      var opProp = oldEff.property("ADBE Effect Opacity");
      if (opProp && opProp.propertyType === PropertyType.PROPERTY) {
        var opKeys = opProp.numKeys || 0;
        var opExpr = !!(opProp.expressionEnabled && opProp.expression);
        var opVal = opProp.value;
        if (opKeys > 0 || opExpr || (typeof opVal === "number" && Math.abs(opVal - 100) > 0.01)) {
          snap.effectOpacity = captureSinglePropFast(opProp, opProp.propertyValueType, "ADBE Effect Opacity");
        }
      }
    } catch (eOp) {}

    for (var i = 1; i <= pCount; i++) {
      var p = oldEff.property(i);
      if (!p || p.propertyType !== PropertyType.PROPERTY) continue;
      if (p.matchName === "ADBE Effect Opacity") continue;

      var pvt = null;
      try { pvt = p.propertyValueType; } catch (e) { continue; }
      if (isUnsupportedOrLinkPropType(pvt)) continue;

      var pName = p.name ? String(p.name) : "";
      var norm = normalizeParamName(pName);
      if (isIgnoredParamNorm(norm)) continue;

      var captured = captureSinglePropFast(p, pvt, pName);
      if (captured) {
        snap.rawItems.push({
          oldIdx: i,
          name: pName,
          normKey: norm,
          aliasKey: getAliasKey(norm),
          oldPvt: pvt,
          src: captured
        });
      }
    }

    return snap;
  }

  function buildPlanFromRawSnapshot(rawSnap, targetTemplate, planCache) {
    var cacheKey = rawSnap.matchName + "#" + rawSnap.propCount;
    var mappings = [];
    var skippedNames = [];
    var usedTargetIndices = {};
    var items = [];

    for (var i = 0; i < rawSnap.rawItems.length; i++) {
      var raw = rawSnap.rawItems[i];
      var matchEntry = null;
      if (raw.normKey && targetTemplate.exactMap[raw.normKey]) {
        matchEntry = targetTemplate.exactMap[raw.normKey];
      } else if (raw.aliasKey && targetTemplate.aliasMap[raw.aliasKey]) {
        matchEntry = targetTemplate.aliasMap[raw.aliasKey];
      }

      if (!matchEntry || usedTargetIndices[matchEntry.propIndex]) {
        skippedNames.push(raw.name);
        continue;
      }
      if (!isTypeCompatible(raw.oldPvt, matchEntry.propertyValueType)) {
        skippedNames.push(raw.name + " (类型不兼容)");
        continue;
      }

      usedTargetIndices[matchEntry.propIndex] = true;
      mappings.push({
        oldIdx: raw.oldIdx,
        name: raw.name,
        oldPvt: raw.oldPvt,
        dstMeta: matchEntry
      });
      items.push({
        src: raw.src,
        dstMeta: matchEntry
      });
    }

    var plan = {
      mappings: mappings,
      skippedNames: skippedNames
    };
    if (!planCache[cacheKey]) {
      planCache[cacheKey] = plan;
    }

    return {
      plan: plan,
      snap: {
        name: rawSnap.name,
        matchName: rawSnap.matchName,
        enabled: rawSnap.enabled,
        effectOpacity: rawSnap.effectOpacity,
        items: items
      }
    };
  }

  function readEffectSnapshotFast(oldEff, plan) {
    var snap = {
      name: oldEff.name ? String(oldEff.name) : "Deep Glow",
      matchName: oldEff.matchName ? String(oldEff.matchName) : "",
      enabled: !!oldEff.enabled,
      effectOpacity: null,
      items: []
    };

    try {
      var opProp = oldEff.property("ADBE Effect Opacity");
      if (opProp && opProp.propertyType === PropertyType.PROPERTY) {
        var opKeys = opProp.numKeys || 0;
        var opExpr = !!(opProp.expressionEnabled && opProp.expression);
        var opVal = opProp.value;
        if (opKeys > 0 || opExpr || (typeof opVal === "number" && Math.abs(opVal - 100) > 0.01)) {
          snap.effectOpacity = captureSinglePropFast(opProp, opProp.propertyValueType, "ADBE Effect Opacity");
        }
      }
    } catch (eOp) {}

    var mappings = plan.mappings;
    for (var i = 0; i < mappings.length; i++) {
      var m = mappings[i];
      var p = null;
      try { p = oldEff.property(m.oldIdx); } catch (eGet) { continue; }
      if (!p) continue;
      var captured = captureSinglePropFast(p, m.oldPvt, m.name);
      if (captured) {
        snap.items.push({
          src: captured,
          dstMeta: m.dstMeta
        });
      }
    }

    return snap;
  }

  function applyPropSnapshotFast(src, dstMeta, targetProp, stats) {
    var written = false;

    if (src.keys.length > 0) {
      if (dstMeta.canVaryOverTime) {
        for (var k = 0; k < src.keys.length; k++) {
          var kObj = src.keys[k];
          var adjVal = adjustValueDimensionsWithMeta(kObj.value, dstMeta);
          targetProp.setValueAtTime(kObj.time, adjVal);
          stats.migratedKeyframes++;
          written = true;
        }

        var actualKeys = 0;
        try { actualKeys = targetProp.numKeys || 0; } catch (eN) {}
        for (var ki = 1; ki <= actualKeys && ki <= src.keys.length; ki++) {
          var ks = src.keys[ki - 1];
          var hasBezier = (typeof KeyframeInterpolationType !== "undefined")
            ? (ks.inType === KeyframeInterpolationType.BEZIER || ks.outType === KeyframeInterpolationType.BEZIER)
            : true;

          if (hasBezier && ks.inEase && ks.inEase.length > 0 && ks.outEase && ks.outEase.length > 0) {
            try {
              var curInLen = targetProp.keyInTemporalEase(ki).length;
              var curOutLen = targetProp.keyOutTemporalEase(ki).length;
              targetProp.setTemporalEaseAtKey(
                ki,
                fitEaseArray(ks.inEase, curInLen),
                fitEaseArray(ks.outEase, curOutLen)
              );
            } catch (eEase) {}
          }

          if (ks.inType !== null && ks.outType !== null) {
            try {
              var curInType = targetProp.keyInInterpolationType(ki);
              var curOutType = targetProp.keyOutInterpolationType(ki);
              if (curInType !== ks.inType || curOutType !== ks.outType) {
                targetProp.setInterpolationTypeAtKey(ki, ks.inType, ks.outType);
              }
            } catch (eInterp) {}
          }

          if (src.isSpatial && dstMeta.isSpatial && ks.inSpatialTangent && ks.outSpatialTangent) {
            try {
              targetProp.setSpatialTangentsAtKey(ki, ks.inSpatialTangent, ks.outSpatialTangent);
            } catch (eSpat) {}
          }
        }
      } else {
        var fallbackVal = adjustValueDimensionsWithMeta(src.keys[0].value, dstMeta);
        if (dstMeta.hasDefault && valuesAlmostEqual(fallbackVal, dstMeta.defaultVal, 0.0001)) {
          stats.skippedDefaultParams++;
        } else {
          targetProp.setValue(fallbackVal);
          written = true;
        }
      }
    } else if (src.value !== null && typeof src.value !== "undefined") {
      var staticAdj = adjustValueDimensionsWithMeta(src.value, dstMeta);
      if (dstMeta.hasDefault && valuesAlmostEqual(staticAdj, dstMeta.defaultVal, 0.0001)) {
        stats.skippedDefaultParams++;
      } else {
        targetProp.setValue(staticAdj);
        written = true;
      }
    }

    if (src.hasExpr && src.expression) {
      try {
        if (dstMeta.canSetExpression) {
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

    var logBuf = [];

    function pushLog(msg) {
      logBuf.push(msg);
    }

    function flushLog() {
      etLog.text = logBuf.join("\r\n");
    }

    function resetLog(title) {
      logBuf = [];
      if (title) {
        logBuf.push(title);
        logBuf.push("----------------------------------------");
      }
      flushLog();
    }

    function updateSummaryUI(pluginInfo, summaryText) {
      if (!pluginInfo) {
        stPlugin.text = "插件：未就绪";
        stSummary.text = summaryText || "";
        return;
      }
      stPlugin.text = pluginInfo.found
        ? ("插件：" + pluginInfo.dg2DisplayName + " [" + pluginInfo.dg2MatchName + "]")
        : "插件：未检测到 Deep Glow 2";
      stSummary.text = summaryText || "";
    }

    resetLog("已就绪（范围：全工程单遍扫描 | 目标名：Deep Glow 2 | 智能跳过默认参数）。\r\n点击「一键替换 + 改名」开始执行。");

    btnRun.onClick = function () {
      var tStart = new Date().getTime();
      try {
        resetLog("[开始执行：全工程单遍替换 + 改名为 Deep Glow 2]");

        // 第 0 步：插件探测（O(N) 且会话级缓存）
        var tDetectStart = new Date().getTime();
        var pluginInfo = detectDeepGlow2Plugin(false);
        var tDetectMs = new Date().getTime() - tDetectStart;

        if (!pluginInfo.found) {
          updateSummaryUI(pluginInfo, "缺少 Deep Glow 2 插件");
          pushLog("错误：未在本机 AE 中检测到 Deep Glow 2 插件！（探测耗时 " + tDetectMs + " ms）");
          if (pluginInfo.glowInstalledList.length > 0) {
            pushLog("当前 Glow 插件：" + pluginInfo.glowInstalledList.slice(0, 10).join(" | "));
          }
          flushLog();
          alert("未检测到 Deep Glow 2 插件，无法执行替换。");
          return;
        }

        // 第 1 步：全工程单遍扫描
        var tScanStart = new Date().getTime();
        var res = scanFullProject(pluginInfo);
        var tScanMs = new Date().getTime() - tScanStart;

        if (!res.ok) {
          updateSummaryUI(null, res.error);
          pushLog("错误：" + res.error);
          flushLog();
          return;
        }

        pushLog("目标插件：" + pluginInfo.dg2DisplayName + " [" + pluginInfo.dg2MatchName + "]（探测 " + tDetectMs + " ms）");
        pushLog(
          "单遍扫描（" + tScanMs + " ms）：旧版待替换 " + res.totalOldCount +
          " 个 | 已有 DG2 " + res.totalDg2Count +
          " 个（待改名 " + res.totalDg2NeedRenameCount + " 个）"
        );

        var needLayerRename = !!(cbRenameLayers.value && res.totalLayerRenameCount > 0);
        if (res.totalOldCount === 0 && res.totalDg2NeedRenameCount === 0 && !needLayerRename) {
          updateSummaryUI(
            pluginInfo,
            "旧版: 0 | 已有 DG2: " + res.totalDg2Count + " | 待改名: 0"
          );
          pushLog("无需修改：全工程所有效果均已是 Deep Glow 2 且名称已正确。（总耗时 " + (new Date().getTime() - tStart) + " ms）");
          flushLog();
          return;
        }

        var stats = {
          replaced: 0,
          failed: 0,
          migratedParams: 0,
          skippedDefaultParams: 0,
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

        var targetTemplate = null;
        var opacityMeta = null;
        var planCache = {};
        var dg2Mn = pluginInfo.dg2MatchName;
        var keepOld = !!cbKeepOld.value;
        var renameLayers = !!cbRenameLayers.value;

        var tExecStart = new Date().getTime();
        app.beginUndoGroup("一键替换并重命名 Deep Glow 2");
        try {
          var layerTasks = res.layerTasks;
          for (var ti = 0; ti < layerTasks.length; ti++) {
            var task = layerTasks[ti];
            try {
              withUnlockedLayer(task.layer, function () {
                var parade = null;
                try { parade = task.layer.property("ADBE Effect Parade"); } catch (eP) {}

                // 1A. 同图层按 effectIndex 降序替换全部旧版 Deep Glow
                if (task.oldIndices.length > 0 && parade) {
                  var sortedIndices = task.oldIndices.slice(0);
                  sortedIndices.sort(function (a, b) { return b - a; });

                  for (var oi = 0; oi < sortedIndices.length; oi++) {
                    var effIdx = sortedIndices[oi];
                    try {
                      parade = task.layer.property("ADBE Effect Parade");
                      if (!parade) throw new Error("无法访问图层效果组");
                      var oldEff = parade.property(effIdx);
                      if (!oldEff) throw new Error("旧效果索引失效 (#" + effIdx + ")");
                      if (!parade.canAddProperty(dg2Mn)) {
                        throw new Error("当前图层无法添加 Deep Glow 2");
                      }

                      // 1. 先纯只读抓取旧效果快照（此时未发生任何结构变更）
                      var rawSnap = null;
                      var snap = null;
                      if (!targetTemplate) {
                        rawSnap = readEffectRawSnapshot(oldEff);
                      } else {
                        var plan = getOrBuildSourcePlan(oldEff, targetTemplate, planCache);
                        for (var sk = 0; sk < plan.skippedNames.length; sk++) {
                          addSkippedParam(plan.skippedNames[sk]);
                        }
                        snap = readEffectSnapshotFast(oldEff, plan);
                      }

                      // 2. 先删旧（或关旧），再建新，彻底解耦 remove() 与 moveTo() 的撤销引用冲突
                      if (keepOld) {
                        if (oldEff.enabled) {
                          try { oldEff.enabled = false; } catch (eDisOld) {}
                        }
                      } else {
                        oldEff.remove();
                      }

                      parade = task.layer.property("ADBE Effect Parade");
                      var added = parade ? parade.addProperty(dg2Mn) : null;
                      if (!added) throw new Error("addProperty 返回空");

                      if (!targetTemplate) {
                        targetTemplate = buildTargetTemplate(added);
                        opacityMeta = buildOpacityMeta(added);
                        var built = buildPlanFromRawSnapshot(rawSnap, targetTemplate, planCache);
                        for (var sk0 = 0; sk0 < built.plan.skippedNames.length; sk0++) {
                          addSkippedParam(built.plan.skippedNames[sk0]);
                        }
                        snap = built.snap;
                      }

                      // 3. 仅当新效果不在目标索引时才 moveTo，栈尾效果零移位
                      if (added.propertyIndex !== effIdx) {
                        added.moveTo(effIdx);
                      }

                      parade = task.layer.property("ADBE Effect Parade");
                      var newEff = parade ? parade.property(effIdx) : null;
                      if (!newEff) throw new Error("无法获取新效果 #" + effIdx);

                      // 4. 仅在必要时设置名称与 enabled（消除冗余 Undo 记录与小眼睛误关）
                      var curEffName = newEff.name ? String(newEff.name) : "";
                      if (curEffName !== TARGET_EFFECT_NAME) {
                        try { newEff.name = TARGET_EFFECT_NAME; } catch (eNm) {}
                      }
                      if (!snap.enabled && newEff.enabled) {
                        newEff.enabled = false;
                      }

                      // 5. 仅写入差异静态值、关键帧与表达式
                      for (var si = 0; si < snap.items.length; si++) {
                        var pair = snap.items[si];
                        var dstMeta = pair.dstMeta;
                        var dstProp = newEff.property(dstMeta.propIndex);
                        if (!dstProp) {
                          addSkippedParam(pair.src.name);
                          continue;
                        }
                        try {
                          applyPropSnapshotFast(pair.src, dstMeta, dstProp, stats);
                        } catch (eApply) {
                          addSkippedParam(pair.src.name + " (写入异常)");
                        }
                      }

                      if (snap.effectOpacity && opacityMeta) {
                        try {
                          var dstOp = newEff.property("ADBE Effect Opacity");
                          if (dstOp) applyPropSnapshotFast(snap.effectOpacity, opacityMeta, dstOp, stats);
                        } catch (eOpW) {}
                      }

                      stats.replaced++;
                    } catch (eSingle) {
                      stats.failed++;
                      if (stats.errors.length < 10) {
                        stats.errors.push("[" + task.compName + " > " + task.layerName + " > #" + effIdx + "] " + String(eSingle));
                      }
                    }
                  }
                }

                // 1B. 若本图层已有需改名的 DG2（或刚替换过），仅扫描本层效果栈统一改名并回读校验
                parade = task.layer.property("ADBE Effect Parade");
                if ((task.hasDg2NeedRename || task.oldIndices.length > 0) && parade) {
                  var liveCount = parade.numProperties;
                  for (var fi = 1; fi <= liveCount; fi++) {
                    var liveEff = parade.property(fi);
                    if (!liveEff) continue;
                    var leName = liveEff.name ? String(liveEff.name) : "";
                    var leMn = liveEff.matchName ? String(liveEff.matchName) : "";
                    var isDg2 = (dg2Mn && leMn === dg2Mn) || isDeepGlow2Match(leName, leMn);
                    if (!isDg2 || leName === TARGET_EFFECT_NAME) continue;

                    try {
                      var beforeName = leName;
                      liveEff.name = TARGET_EFFECT_NAME;
                      var afterName = liveEff.name ? String(liveEff.name) : "";
                      if (afterName === TARGET_EFFECT_NAME || afterName.indexOf(TARGET_EFFECT_NAME) === 0) {
                        stats.renamedEffects++;
                      } else {
                        stats.renameErrors.push("[" + task.compName + " > " + task.layerName + " > #" + fi + "] 改名未生效：\"" + beforeName + "\" -> \"" + afterName + "\"");
                      }
                    } catch (eRen) {
                      stats.renameErrors.push("[" + task.compName + " > " + task.layerName + " > #" + fi + "] " + String(eRen));
                    }
                  }
                }

                // 1C. 可选同步修改当前图层名
                if (renameLayers && task.needLayerRename) {
                  var oldLyrName = task.layer.name ? String(task.layer.name) : "";
                  var nextLyrName = oldLyrName.replace(/deep\s*glow/ig, TARGET_EFFECT_NAME);
                  if (nextLyrName !== oldLyrName) {
                    try {
                      task.layer.name = nextLyrName;
                      if (task.layer.name === nextLyrName) {
                        stats.renamedLayers++;
                      } else {
                        stats.renameErrors.push("[图层 " + task.compName + " > #" + task.layerIndex + "] 改名后回读为 \"" + task.layer.name + "\"");
                      }
                    } catch (eLyr) {
                      stats.renameErrors.push("[图层 " + task.compName + " > " + oldLyrName + "] " + String(eLyr));
                    }
                  }
                }
              });
            } catch (eLayer) {
              stats.failed++;
              if (stats.errors.length < 10) {
                stats.errors.push("[" + task.compName + " > " + task.layerName + "] 图层锁定/访问异常：" + String(eLayer));
              }
            }
          }
        } finally {
          app.endUndoGroup();
        }

        var tExecMs = new Date().getTime() - tExecStart;
        var tTotalMs = new Date().getTime() - tStart;
        var remainingOld = res.totalOldCount - stats.replaced;

        var summaryMsg = "替换: " + stats.replaced +
          " | 改名: " + stats.renamedEffects +
          " | 剩余旧版: " + remainingOld +
          " | " + tTotalMs + "ms";
        updateSummaryUI(pluginInfo, summaryMsg);

        pushLog("替换旧版：成功 " + stats.replaced + " 个 | 失败 " + stats.failed + " 个 | 剩余 " + remainingOld + " 个");
        pushLog("迁移详情：实际写入 " + stats.migratedParams + " 项（智能跳过默认参数 " + stats.skippedDefaultParams + " 项）| 关键帧 " + stats.migratedKeyframes + " 个 | 表达式 " + stats.migratedExpressions + " 条");
        pushLog("效果重命名（已回读校验）：补改 " + stats.renamedEffects + " 个 -> \"Deep Glow 2\"");
        if (renameLayers) {
          pushLog("图层重命名：成功 " + stats.renamedLayers + " 个");
        }
        pushLog("耗时统计：总计 " + tTotalMs + " ms（插件探测 " + tDetectMs + " ms | 单遍扫描 " + tScanMs + " ms | 替换改名 " + tExecMs + " ms）");
        if (stats.skippedParamNames.length > 0) {
          pushLog("跳过版本差异参数：" + stats.skippedParamNames.slice(0, 12).join(", "));
        }
        if (stats.errors.length > 0) {
          pushLog("替换错误明细：");
          for (var e1 = 0; e1 < stats.errors.length; e1++) pushLog("  - " + stats.errors[e1]);
        }
        if (stats.renameErrors.length > 0) {
          pushLog("改名错误/回读不一致明细：");
          for (var e2 = 0; e2 < stats.renameErrors.length; e2++) pushLog("  - " + stats.renameErrors[e2]);
        }
        pushLog("提示：如需还原，在 AE 按 Ctrl+Z 即可一键撤回。");
        flushLog();
      } catch (eRun) {
        pushLog("执行异常：" + String(eRun));
        flushLog();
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
