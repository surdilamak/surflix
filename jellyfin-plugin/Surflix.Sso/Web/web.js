/*
 * Surflix SSO: start playback after a Surflix "Play" handoff, then send the viewer back to Surflix when the player closes.
 * Injected into Jellyfin web's index.html by the plugin. Plain ES2017, no globals other than window.ApiClient.
 * It does nothing unless the handoff page left sessionStorage['surflix.play'] = {item, returnTo, at} (younger than 2 minutes).
 * On any failure or timeout it stops and leaves the viewer on Jellyfin's details page (PLAN sso-direct-play §2.3, §2.4).
 */
(function () {
  'use strict';
  if (window.top !== window.self) return;

  var KEY = 'surflix.play';
  var HOSTS = /*HOSTS*/[]/*END*/;
  var play = null;
  try {
    var raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    sessionStorage.removeItem(KEY); // single use: a reload must not start it again
    play = JSON.parse(raw);
  } catch (e) { return; }
  if (!play || typeof play !== 'object') return;
  if (!/^[0-9a-f]{32}$/.test(String(play.item)) || typeof play.at !== 'number' || Date.now() - play.at > 120000) return;
  if (!allowed(play.returnTo)) return;

  function allowed(url) {
    try {
      var u = new URL(url);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
      var h = u.hostname.toLowerCase();
      if (h === location.hostname.toLowerCase()) return false;
      for (var i = 0; i < HOSTS.length; i++) {
        var pat = String(HOSTS[i]).toLowerCase();
        if (pat.indexOf('*.') === 0 ? h.slice(-(pat.length - 1)) === pat.slice(1) : h === pat) return true;
      }
    } catch (e) {}
    return false;
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function api() { return window.ApiClient; }

  // Wait (up to 15 s) for a signed-in client with an open websocket: the Play command arrives over that socket.
  function ready() {
    var started = Date.now();
    return new Promise(function (resolve, reject) {
      (function poll() {
        var c = api();
        var ok = false;
        try {
          ok = !!(c && c.getCurrentUserId && c.getCurrentUserId() && c.accessToken && c.accessToken());
          if (ok && typeof c.isWebSocketOpen === 'function') ok = !!c.isWebSocketOpen();
        } catch (e) { ok = false; }
        if (ok) { resolve(c); return; }
        if (Date.now() - started > 15000) { reject(new Error('client')); return; }
        setTimeout(poll, 200);
      })();
    });
  }

  function get(c, path, params) {
    return c.ajax({ type: 'GET', url: c.getUrl(path, params), dataType: 'json' });
  }

  function resumeTicks(item) {
    var d = item && item.UserData;
    return d && d.PlaybackPositionTicks > 0 && !d.Played ? d.PlaybackPositionTicks : 0;
  }

  // What to play: a movie or episode as is; a series -> Next up (an episode in progress, else the next unwatched, else S1E1).
  function resolve(c) {
    var uid = c.getCurrentUserId();
    return get(c, 'Users/' + uid + '/Items/' + play.item, { fields: 'UserData' }).then(function (item) {
      if (!item || !item.Id) throw new Error('item');
      if (item.Type !== 'Series') return { id: item.Id, ticks: resumeTicks(item) };
      return get(c, 'Shows/NextUp', { seriesId: item.Id, userId: uid, enableResumable: true, disableFirstEpisode: false, limit: 1, fields: 'UserData' }).then(function (r) {
        var ep = r && r.Items && r.Items[0];
        if (ep) return { id: ep.Id, ticks: resumeTicks(ep) };
        return get(c, 'Shows/' + item.Id + '/Episodes', { userId: uid, season: 1, limit: 1, fields: 'UserData' }).then(function (e) {
          var first = e && e.Items && e.Items[0];
          if (!first) throw new Error('episode');
          return { id: first.Id, ticks: 0 }; // everything watched: from the start
        });
      });
    });
  }

  function ownSessionId(c) {
    return get(c, 'Sessions', { deviceId: c.deviceId() }).then(function (list) {
      for (var i = 0; list && i < list.length; i++) {
        if (list[i].DeviceId === c.deviceId()) return list[i].Id;
      }
      throw new Error('session');
    });
  }

  function send(c, target) {
    return ownSessionId(c).then(function (sid) {
      var params = { playCommand: 'PlayNow', itemIds: target.id };
      if (target.ticks > 0) params.startPositionTicks = target.ticks;
      return c.ajax({ type: 'POST', url: c.getUrl('Sessions/' + sid + '/Playing', params) });
    });
  }

  // Close = the hash leaves #/video after we saw it. Give up watching if the player never opens.
  function watchForClose() {
    var inVideo = /^#\/?video/.test(location.hash);
    var stop = false;
    function end() { stop = true; window.removeEventListener('hashchange', onChange); }
    function onChange() {
      if (stop) return;
      var now = /^#\/?video/.test(location.hash);
      if (now) { inVideo = true; return; }
      if (inVideo) {
        end();
        if (allowed(play.returnTo)) location.replace(play.returnTo);
      }
    }
    window.addEventListener('hashchange', onChange);
    setTimeout(function () { if (!inVideo) end(); }, 30000);
  }

  ready().then(function (c) {
    return resolve(c).then(function (target) {
      watchForClose();
      return send(c, target).catch(function () { return sleep(2000).then(function () { return send(c, target); }); });
    });
  }).catch(function () {
    // Stay on the details page; the viewer presses Jellyfin's own Play.
  });
})();
