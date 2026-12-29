/* 秘境星仪 — 主题配乐播放引擎 (外部 M4A 成品优先 + 轻度母带与响度 1.2 + 合成兜底)
 * - 还原最初版干净直出的音质路线：去掉重度 EQ 削噪与抽吸式压缩，保留清晰高保真原声
 * - 仅做基础防削波保护与目标响度校准（1.2），同时保留 3D 音频律动、钟表滴答与休眠淡出恢复
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'mijing_xingyi_bgm_v1';

  var AUDIO_FILES = {
    obsidianGold: { src: './audio/obsidian-gold.m4a', title: '黑曜鎏金', trim: 1.2 },
    celestialSilver: { src: './audio/celestial-silver.m4a', title: '苍穹秘银', trim: 1.2 },
    arcaneEmerald: { src: './audio/arcane-emerald.m4a', title: '秘境翡翠', trim: 1.2 },
    emeraldSanctum: { src: './audio/arcane-emerald.m4a', title: '秘境翡翠', trim: 1.2 },
    voidAmethyst: { src: './audio/void-amethyst.m4a', title: '虚空紫晶', trim: 1.2 }
  };

  var state = {
    enabled: false,
    volume: 1.2,
    tickEnabled: true,
    themeKey: 'obsidianGold',
    suspended: false,
    mode: 'file'
  };

  try {
    var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (typeof saved.volume === 'number' && isFinite(saved.volume)) {
        state.volume = Math.max(0, Math.min(1.5, saved.volume));
      }
      if (typeof saved.tickEnabled === 'boolean') {
        state.tickEnabled = saved.tickEnabled;
      }
    }
  } catch (e) {}

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        volume: state.volume,
        tickEnabled: state.tickEnabled
      }));
    } catch (e) {}
  }

  var actx = null;
  var masterGain = null;
  var musicGain = null;
  var tickGain = null;
  var analyser = null;
  var freqData = null;
  var audioEl = null;
  var mediaSource = null;
  var tickTimer = null;
  var lastTickSec = -1;
  var tickParity = 0;
  var currentLoadedKey = '';
  var fallbackTimer = null;
  var themeSwitchTimer = null;

  function getTrack() {
    return AUDIO_FILES[state.themeKey] || AUDIO_FILES.obsidianGold;
  }

  function ensureAudioGraph() {
    if (actx) return true;
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    try {
      actx = new Ctor();
    } catch (e) {
      return false;
    }

    // 最初版直出路线：仅保留极轻次声波高通与防削波限幅，不破坏高频空气感与动态
    var subHp = actx.createBiquadFilter();
    subHp.type = 'highpass';
    subHp.frequency.value = 28;
    subHp.Q.value = 0.7;

    var safetyLimiter = actx.createDynamicsCompressor();
    safetyLimiter.threshold.value = -0.5;
    safetyLimiter.knee.value = 6.0;
    safetyLimiter.ratio.value = 12;
    safetyLimiter.attack.value = 0.002;
    safetyLimiter.release.value = 0.12;

    musicGain = actx.createGain();
    musicGain.gain.value = 1.2;

    tickGain = actx.createGain();
    tickGain.gain.value = 0.16;

    masterGain = actx.createGain();
    masterGain.gain.value = 0.0001;

    analyser = actx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    freqData = new Uint8Array(analyser.frequencyBinCount);

    audioEl = new Audio();
    audioEl.loop = true;
    audioEl.preload = 'auto';
    audioEl.crossOrigin = 'anonymous';

    try {
      mediaSource = actx.createMediaElementSource(audioEl);
      mediaSource.connect(subHp);
    } catch (e) {
      mediaSource = null;
    }

    subHp.connect(safetyLimiter);
    safetyLimiter.connect(musicGain);

    musicGain.connect(masterGain);
    tickGain.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(actx.destination);

    audioEl.addEventListener('error', function () {
      if (state.enabled && !state.suspended) {
        startFallbackTone();
      }
    });

    return true;
  }

  function stopFallbackTone() {
    if (fallbackTimer) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function clearThemeSwitchTimer() {
    if (themeSwitchTimer) {
      clearTimeout(themeSwitchTimer);
      themeSwitchTimer = null;
    }
  }

  function startFallbackTone() {
    if (!actx || !musicGain || fallbackTimer) return;
    state.mode = 'fallback';
    var notes = {
      obsidianGold: [146.83, 220.0, 293.66],
      celestialSilver: [196.0, 246.94, 392.0],
      arcaneEmerald: [164.81, 246.94, 329.63],
      emeraldSanctum: [164.81, 246.94, 329.63],
      voidAmethyst: [110.0, 164.81, 220.0]
    };
    var idx = 0;
    var trigger = function () {
      if (!state.enabled || state.suspended || !actx) return;
      var sc = notes[state.themeKey] || notes.obsidianGold;
      var now = actx.currentTime;
      var osc = actx.createOscillator();
      var g = actx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(sc[idx % sc.length], now);
      idx++;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.08, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
      osc.connect(g);
      g.connect(musicGain);
      osc.start(now);
      osc.stop(now + 2.5);
    };
    trigger();
    fallbackTimer = setInterval(trigger, 2200);
  }

  function loadAndPlayThemeAudio() {
    if (!audioEl) return;
    var tr = getTrack();
    var canonicalKey = state.themeKey === 'emeraldSanctum' ? 'arcaneEmerald' : state.themeKey;
    stopFallbackTone();
    state.mode = 'file';
    if (currentLoadedKey !== canonicalKey || audioEl.getAttribute('src') !== tr.src) {
      currentLoadedKey = canonicalKey;
      audioEl.src = tr.src;
      audioEl.load();
    }
    var p = audioEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(function () {
        if (state.enabled && !state.suspended) {
          startFallbackTone();
        }
      });
    }
  }

  function triggerClockTick() {
    if (!actx || !masterGain || !state.enabled || !state.tickEnabled || state.suspended) return;
    var nowSec = Math.floor(Date.now() / 1000);
    if (nowSec === lastTickSec) return;
    lastTickSec = nowSec;
    tickParity = 1 - tickParity;

    var now = actx.currentTime;
    var osc = actx.createOscillator();
    var bp = actx.createBiquadFilter();
    var env = actx.createGain();

    var baseHz = state.themeKey === 'voidAmethyst' ? 2150 : (state.themeKey === 'celestialSilver' ? 2920 : 2450);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz * (tickParity ? 1.05 : 0.95), now);
    osc.frequency.exponentialRampToValueAtTime(820, now + 0.011);

    bp.type = 'bandpass';
    bp.frequency.value = baseHz;
    bp.Q.value = 4.6;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.04, now + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    osc.connect(bp);
    bp.connect(env);
    env.connect(tickGain);

    osc.start(now);
    osc.stop(now + 0.028);
  }

  function startLoops() {
    stopLoops();
    if (!state.enabled || state.suspended) return;
    tickTimer = setInterval(triggerClockTick, 120);
  }

  function stopLoops() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function syncGain(timeConstant) {
    if (!actx || !masterGain) return;
    var now = actx.currentTime;
    var target = (state.enabled && !state.suspended) ? Math.max(0.0001, state.volume) : 0.0001;
    var tc = (typeof timeConstant === 'number' && isFinite(timeConstant))
      ? timeConstant
      : (state.enabled && !state.suspended ? 0.18 : 0.12);
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(target, now, tc);
    if (musicGain) {
      musicGain.gain.value = 1.2;
    }
    if (audioEl) {
      audioEl.volume = 1.0;
    }
  }

  function emitChange() {
    try {
      window.dispatchEvent(new CustomEvent('mj-bgm-change', { detail: getState() }));
    } catch (e) {}
  }

  function setEnabled(want) {
    state.enabled = !!want;
    clearThemeSwitchTimer();
    if (state.enabled) {
      if (!ensureAudioGraph()) {
        state.enabled = false;
        emitChange();
        return false;
      }
      if (actx && actx.state === 'suspended') {
        try { actx.resume(); } catch (e) {}
      }
      syncGain(0.18);
      loadAndPlayThemeAudio();
      startLoops();
    } else {
      stopLoops();
      stopFallbackTone();
      if (audioEl) {
        try { audioEl.pause(); } catch (e) {}
      }
      syncGain(0.10);
    }
    emitChange();
    return state.enabled;
  }

  function toggle() {
    return setEnabled(!state.enabled);
  }

  function setVolume(vol) {
    if (typeof vol !== 'number' || !isFinite(vol)) return;
    state.volume = Math.max(0, Math.min(1.5, vol));
    saveState();
    syncGain(0.10);
    emitChange();
  }

  function setTickEnabled(want) {
    state.tickEnabled = !!want;
    saveState();
    emitChange();
  }

  function setTheme(themeKey) {
    if (!AUDIO_FILES[themeKey] || state.themeKey === themeKey) return;
    state.themeKey = themeKey;
    clearThemeSwitchTimer();
    if (actx && state.enabled && !state.suspended) {
      syncGain(0.045);
      themeSwitchTimer = setTimeout(function () {
        themeSwitchTimer = null;
        if (!state.enabled || state.suspended) return;
        loadAndPlayThemeAudio();
        syncGain(0.16);
      }, 95);
    }
    emitChange();
  }

  function setSuspended(isSusp) {
    var next = !!isSusp;
    if (state.suspended === next) return;
    state.suspended = next;
    clearThemeSwitchTimer();
    if (actx) {
      if (next) {
        stopLoops();
        stopFallbackTone();
        if (audioEl) {
          try { audioEl.pause(); } catch (e) {}
        }
        syncGain(0.10);
      } else if (state.enabled) {
        if (actx.state === 'suspended') {
          try { actx.resume(); } catch (e) {}
        }
        syncGain(0.18);
        loadAndPlayThemeAudio();
        startLoops();
      }
    }
  }

  function getAudioLevel() {
    if (!analyser || !freqData || !state.enabled || state.suspended) {
      return { bass: 0, mid: 0, high: 0, overall: 0 };
    }
    analyser.getByteFrequencyData(freqData);
    var b = 0, m = 0, h = 0, i;
    for (i = 0; i < 8; i++) b += freqData[i];
    for (i = 8; i < 36; i++) m += freqData[i];
    for (i = 36; i < 96; i++) h += freqData[i];
    b /= (8 * 255);
    m /= (28 * 255);
    h /= (60 * 255);
    return {
      bass: b,
      mid: m,
      high: h,
      overall: b * 0.5 + m * 0.35 + h * 0.15
    };
  }

  function getState() {
    return {
      enabled: state.enabled,
      volume: state.volume,
      tickEnabled: state.tickEnabled,
      themeKey: state.themeKey,
      trackTitle: getTrack().title,
      mode: state.mode,
      suspended: state.suspended
    };
  }

  window.__MJ_BGM__ = {
    toggle: toggle,
    setEnabled: setEnabled,
    setVolume: setVolume,
    setTickEnabled: setTickEnabled,
    setTheme: setTheme,
    setSuspended: setSuspended,
    getAudioLevel: getAudioLevel,
    getState: getState
  };
})();
