(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});

  /**
   * Model catalog for ALLINONE.
   *
   * ALLINONE only uses its own AI. No models from other companies are listed.
   * - Offline Lite (js/brain.js) is the built-in brain that runs today.
   * - ONE-* entries are ALLINONE's own planned models (available: false until released).
   * - When a ONE model is ready, it can run on the person's device through the
   *   on-device engine (js/ai-engine.js) with available: true and source 'WebLLM'.
   * - No model weights are shipped in this repository.
   */
  var CATALOG = [

    // --- ALLINONE roadmap models (not available yet) ---
    {
      id: 'one-1',
      displayName: 'ONE-1',
      // When models/one-1/manifest.json exists on the site, ONE-1 turns on by itself.
      manifestUrl: 'models/one-1/manifest.json',
      short: 'ALLINONE\'s first own model',
      family: 'ALLINONE',
      source: 'ALLINONE',
      sizeLabel: '—',
      vramHintMB: null,
      context: null,
      available: false,
      recommended: false,
      description: 'First-generation ALLINONE model. Not released. No weights in this repository.',
      reason: 'ONE-1 is planned and has not been released. See docs/ONE-1-RELEASE-CHECKLIST.md.'
    },
    {
      id: 'one-1-pro',
      displayName: 'ONE-1 Pro',
      // The bigger, smarter ONE-1 (the Full training). For ALLINONE Pro members.
      // Upload it as models/one-1-pro/ and it turns on by itself.
      manifestUrl: 'models/one-1-pro/manifest.json',
      pro: true,
      short: 'Smarter ONE-1 for Pro members',
      family: 'ALLINONE',
      source: 'ALLINONE',
      sizeLabel: '—',
      vramHintMB: null,
      context: null,
      available: false,
      recommended: false,
      description: 'The bigger, smarter ONE-1. For ALLINONE Pro members.',
      reason: 'ONE-1 Pro has not been uploaded yet.'
    },
    {
      id: 'one-2',
      displayName: 'ONE-2',
      short: 'Second generation',
      family: 'ALLINONE',
      source: 'ALLINONE',
      sizeLabel: '—',
      vramHintMB: null,
      context: null,
      available: false,
      recommended: false,
      description: 'Planned second-generation ALLINONE model.',
      reason: 'Roadmap entry. Not installed in this build.'
    },
    {
      id: 'one-3.x',
      displayName: 'ONE-3.x',
      short: 'Future model family',
      family: 'ALLINONE',
      source: 'ALLINONE',
      sizeLabel: '—',
      vramHintMB: null,
      context: null,
      available: false,
      recommended: false,
      description: 'Future model family. Availability depends on a future release.',
      reason: 'Future roadmap entry.'
    },
    {
      id: 'one-4',
      displayName: 'ONE-4',
      short: 'Future high-capability model',
      family: 'ALLINONE',
      source: 'ALLINONE',
      sizeLabel: '—',
      vramHintMB: null,
      context: null,
      available: false,
      recommended: false,
      description: 'Future high-capability ALLINONE model.',
      reason: 'Roadmap entry. Not installed in this build.'
    }
  ];

  function list(options) {
    options = options || {};
    var onlyAvailable = options.onlyAvailable === true;
    var result = [];
    for (var i = 0; i < CATALOG.length; i++) {
      var m = CATALOG[i];
      if (onlyAvailable && !m.available) continue;
      result.push(Object.assign({}, m));
    }
    return result;
  }

  function get(id) {
    if (!id) return null;
    for (var i = 0; i < CATALOG.length; i++) {
      if (CATALOG[i].id === id) return Object.assign({}, CATALOG[i]);
    }
    return null;
  }

  function isSelectable(id) {
    var m = get(id);
    return !!(m && m.available);
  }

  /** ALLINONE's own model (kept in saved settings even before it's released). */
  function isOwn(id) {
    var m = get(id);
    return !!(m && m.family === 'ALLINONE');
  }

  /** Turn on a model once its files are found on the site. */
  function markAvailable(id, patch) {
    for (var i = 0; i < CATALOG.length; i++) {
      if (CATALOG[i].id === id) {
        Object.assign(CATALOG[i], patch || {}, { available: true });
        return true;
      }
    }
    return false;
  }

  ALLINONE.engineCatalog = {
    list: list,
    get: get,
    isSelectable: isSelectable,
    isOwn: isOwn,
    markAvailable: markAvailable,
    // Expose raw length for tests
    _count: CATALOG.length
  };
})(typeof window !== 'undefined' ? window : global);
