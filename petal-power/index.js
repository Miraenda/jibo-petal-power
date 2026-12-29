'use strict';
/*
 * Petal Power — a 5x1 skill for Jibo.
 * The Jibo version of Miraenda's Petal Power flower game (the Muse
 * Charm Space of the same name): the same easy-level roster of 22
 * common flowers, the same real photographs and botanical
 * illustrations, and the same researched notes for every flower --
 * practical facts, a historical note and a fun fact, shown after
 * every answer. The screen is drawn with PIXI (Jibo's face renderer)
 * on a 1280x720 view. ES2015 only (Jibo is Chrome 53 / Node 6).
 */
const fs = require('fs');
const path = require('path');
const jibo = require('jibo');
const { BeSkill } = require('@be/be-framework');
const { FLOWERS } = require('./flowers');
/* Jibo's PIXI is a runtime global; read it in open(), when the face
   renderer is up — not at module load (per the working skill examples). */
let PIXI = null;

/* ================= Game constants (identical to the Charm version) ================= */
const TIMER_SECONDS = 30;
const QUESTIONS_PER_GAME = 10;
const POINTS_PER_CORRECT = 100;
const TIME_BONUS_PER_SECOND = 5;
/* The verdict on the results screen rotates, one pick per answer.
   Never "Wrong" or "Incorrect" (Miraenda's wording). */
const RIGHT_WORDS = ['Correct', 'You got it', 'Right', 'Good job'];
const WRONG_WORDS = ['Not quite', 'Almost', 'So close', 'Good try'];
const TIMEOUT_WORD = 'Out of time';

/* ================= Colours (the Space's palette) ================= */
const PURPLE = 0x6A1B9A, PURPLE_DEEP = 0x43105F, PURPLE_MID = 0x8E44AD;
const GOLD = 0xC9A227, GOLD_DEEP = 0x9A7B14;
const BG = 0xF3EAF9, CREAM = 0xFAF0D7, PAPER = 0xFFFAF0;
const INK = 0x2E103F, DIM = 0x6D5A7A, BORDER = 0xD9C6A5;
const LILAC = 0xEAD9FB, LILAC_DIM = 0xD9C2F2, SPLASH_TRACK = 0x2E1145;
const GOOD = 0x2E7D32, BAD = 0xB23A1D, WHITE = 0xFFFFFF;
/* Every Quit / Quit game button in the skill wears this deep
   red — Miraenda's call: leaving should never be the same
   colour as the buttons you play with. Same red on every
   screen, so Quit always looks like Quit. */
const QUIT_RED = 0xA31621;
const FONT_HEAD = 'Proxima Nova Soft', FONT_BODY = 'Proxima Nova';

const W = 1280, H = 720;

/* The flower row across the top of every screen: the same eight
   flowers, in the same order, as the row on the Charm version.
   v1.2.6: the tiles are pre-rendered PNGs (tiles/ in the skill) —
   each print contain-fitted WHOLE onto its approved pastel ground
   (rose baby blue, sunflower mint green, tulip light pink,
   lavender seafoam, daisy light orange, peony lemon yellow, iris
   blush, poppy soft cream), exactly as in Miraenda's approved
   mocks, so no flower is ever cropped by the row. Three heights:
   the splash row is taller (153x192 at y 18, ending right above
   the title), the start / how-to / scoreboard row is 153x191 at
   y 14, and the end strip is 153x136 at y 14. (v1.2.13: the
   guess and results screens lost their strip — Miraenda's
   call, Dec 21 — so their content starts at the very top.)
   Eight across at 153 wide with 8px gaps fills the 1280 screen
   exactly, edge to edge. */
const SPLASH_ROW_IDS = ['rose', 'sunflower', 'tulip', 'lavender', 'daisy', 'peony', 'iris', 'poppy'];
const ROW_TILE_W = 153, ROW_GAP = 8;
const SPLASH_ROW_Y = 18, SPLASH_ROW_H = 192;
const TALL_ROW_Y = 14, TALL_ROW_H = 191;
const SHORT_ROW_Y = 14, SHORT_ROW_H = 136;
/* Quiz layout: v1.2.6 (guess screen rev 9, approved) as
   reworked in v1.2.13 (Miraenda, Dec 21): the flower strip is
   GONE from the top and everything sits at the top of the
   screen. The photo frame (x 29–545, y 14–520) holds the
   flower's approved reframed quiz tile (510x500, whole flower
   centred, no blur), with the credit line under it fully on
   screen. The centre column (x 668) stacks the counter
   "1 / 10", the level BADGE, Score, the gold Hint button,
   Restart and the sound toggles, all in the top half. The
   right block (answers column x 792–1240) starts at the top
   too: "Timer" centred on the column, the bar + "30s"
   spanning the full column width edge to edge with the
   buttons, then the question and the four answers. */
const QUIZ_COL_X = 1016;              /* centre of the answers column */
const QUIZ_MID_X = 668;               /* centre of the middle section */
const QUIZ_COUNT_Y = 154, QUIZ_BADGE_Y = 234, QUIZ_SCORE_Y = 314;
const QUIZ_HINT_Y = 392, QUIZ_RESTART_Y = 474;
const TIMER_BAR_X = 802, TIMER_BAR_Y = 160, TIMER_BAR_H = 16;
const TIMER_CAP_Y = 136, TIMER_CAP_X = 1026;
const QUIZ_PHOTO_X = 32, QUIZ_PHOTO_Y = 113, QUIZ_PHOTO_W = 510, QUIZ_PHOTO_H = 500;
const QUIZ_CREDIT_Y = 632;

/* v1.2.6 sound toggles (speaker + music note, side by side on
   EVERY screen): THE placement constant. Each entry is the
   pair's top-left corner on that screen — chosen in the free
   space the approved mock layout already has there, so nothing
   approved moves or resizes. The pair is 136 wide x 64 tall
   (two 64x64 buttons, 8px apart). To move the toggles, change
   the one line for that screen here. */
const TOGGLE_SPOTS = {
  splash: [1112, 632],  /* bottom-right corner, clear of Play */
  home: [1119, 218],    /* top-right; right edge justified with the Hard button's right edge. v1.2.25: the pair is BUILT here (the base layout) and settles at top 88 when the entrance expands the screen — showHome records the settled pair box */
  quiz: [600, 518],     /* centre column under Restart, the column centred on the photo (v1.2.14; +24 down in v1.2.16) */
  reveal: [18, 96],     /* v1.2.15: stacked UP-AND-DOWN at the LEFT margin, the speaker button's top level with the photo frame's top border */
  end: [1021, 372],     /* far right of the Score line, right edge on Quit's edge; drawEndScreen adds the +34 shift when the heading wraps, so the pair follows the Score line */
  howto: [24, 630],     /* bottom-left; pair top level with the Back button's top */
  board: [24, 618]      /* bottom-left, left of Back, clear in the wipe-confirm state too */
};
/* Screens whose toggle pair stacks vertically (speaker on top,
   music note below) instead of side by side — the pair is then
   64 wide x 136 tall. Miraenda's call for the results screen,
   Dec 21. */
const TOGGLE_VERTICAL = { reveal: true };

/* ================= Small helpers ================= */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function pickOne(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
/* v1.2.8 speech helpers. escapeEsml: embodied speech reads
   ESML markup, so plain text going into it escapes &, < and >. */
function escapeEsml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
/* Split an utterance into chunks of at most ~450 characters,
   on sentence boundaries where possible (the 5x1 docs' figure
   for keeping one speak() call short). */
function splitSpeech(text) {
  const sentences = String(text).match(/[^.!?]+[.!?]+["']?\s*|[^.!?]+$/g) || [String(text)];
  const chunks = [];
  let cur = '';
  sentences.forEach(function (s) {
    let rest = s;
    while (rest.length > 450) {           /* one very long sentence: split on a space */
      let cut = rest.lastIndexOf(' ', 450);
      if (cut < 100) cut = 450;
      if (cur) { chunks.push(cur); cur = ''; }
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut).replace(/^\s+/, '');
    }
    if ((cur + rest).length > 450 && cur) { chunks.push(cur); cur = ''; }
    cur += rest;
  });
  if (cur) chunks.push(cur);
  return chunks;
}
function makeText(str, size, color, opts) {
  opts = opts || {};
  const style = { fontFamily: opts.font || FONT_HEAD, fontSize: size, fill: color,
    fontWeight: opts.weight || 'bold', align: opts.align || 'center' };
  if (opts.wrap) { style.wordWrap = true; style.wordWrapWidth = opts.wrap; }
  if (opts.lineHeight) style.lineHeight = opts.lineHeight;
  if (opts.fstyle) style.fontStyle = opts.fstyle;
  const t = new PIXI.Text(str, style);
  t.anchor.set(0.5, 0.5);
  return t;
}
function roundRect(g, x, y, w, h, r) { g.drawRoundedRect(x, y, w, h, r); return g; }
/* Greedy word-wrap line count, for laying out wrapped text before
   PIXI measures it: keeps every screen's layout identical on the
   robot and in the smoke test. */
function wrapLines(text, fontSize, wrapWidth) {
  const cpl = Math.max(4, Math.floor(wrapWidth / (fontSize * 0.50)));
  const words = String(text).split(/\s+/);
  let lines = 1, cur = 0;
  words.forEach(function (wd) {
    const need = cur === 0 ? wd.length : cur + 1 + wd.length;
    if (need > cpl && cur > 0) { lines++; cur = wd.length; }
    else { cur = need; }
  });
  return lines;
}
/* The same greedy wrap as wrapLines, returning the line strings
   themselves — the results story renders line by line so each
   section's label can sit inline at the start of its first line
   in purple while the rest of the line runs in ink. */
function wrapTextLines(text, fontSize, wrapWidth) {
  const cpl = Math.max(4, Math.floor(wrapWidth / (fontSize * 0.50)));
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  words.forEach(function (wd) {
    const need = cur === '' ? wd.length : cur.length + 1 + wd.length;
    if (need > cpl && cur !== '') { lines.push(cur); cur = wd; }
    else { cur = cur === '' ? wd : cur + ' ' + wd; }
  });
  if (cur !== '') lines.push(cur);
  return lines.length ? lines : [''];
}
function clearLayer(layer) {
  while (layer.children.length) layer.removeChild(layer.children[0]);
}

/* A photo/illustration scaled to FILL its whole w x h frame
   (cover): the image is scaled up or down until it covers the
   frame completely — no backing colour, no letterbox bands —
   and any overflow is cropped symmetrically off opposite sides
   (a centred crop window into the source texture), per
   Miraenda's rule for the Jibo screens. The rendered size, the
   crop window and the source size are recorded on the container
   so the smoke test can prove the fill from the real dimensions. */
function coverSprite(tex, iw, ih, w, h, zoom) {
  const c = new PIXI.Container();
  const tw = (tex && tex.width) || iw || w;
  const th = (tex && tex.height) || ih || h;
  /* zoom > 1 tightens the centred crop window further, so the
     subject itself renders bigger inside the same frame */
  const sc = Math.max(w / tw, h / th) * (zoom || 1);
  const cw = w / sc, ch = h / sc;               /* source window that fills the frame */
  const cx = (tw - cw) / 2, cy = (th - ch) / 2; /* centred in the source */
  let useTex = tex;
  let cropped = false;
  try {
    if (tex && tex.baseTexture && typeof PIXI.Texture === 'function' && PIXI.Rectangle) {
      useTex = new PIXI.Texture(tex.baseTexture, new PIXI.Rectangle(cx, cy, cw, ch));
      cropped = true;
    }
  } catch (e) { useTex = tex; cropped = false; }
  const spr = new PIXI.Sprite(useTex);
  spr.scale.set(sc, sc);
  if (cropped) {
    spr.position.set(0, 0);
  } else {
    /* fallback (no texture framing available): centre the full
       scaled image over the frame so the same centred crop shows */
    spr.anchor.set(0.5, 0.5);
    spr.position.set(w / 2, h / 2);
  }
  c.addChild(spr);
  c.renderedW = tw * sc;
  c.renderedH = th * sc;
  c.srcX = cx; c.srcY = cy; c.srcW = cw; c.srcH = ch;
  c.srcFullW = tw; c.srcFullH = th;
  c.frameW = w;
  c.frameH = h;
  return c;
}

/* An image scaled to fit INSIDE its w x h frame (contain): the
   whole picture shows, centred, never cropped — used for the
   results screen's botanical illustration, which sits whole on
   its light cream ground (v1.2.6; the photos still cover-fill). */
function containSprite(tex, iw, ih, w, h) {
  const c = new PIXI.Container();
  const tw = (tex && tex.width) || iw || w;
  const th = (tex && tex.height) || ih || h;
  const sc = Math.min(w / tw, h / th);
  const spr = new PIXI.Sprite(tex);
  spr.anchor.set(0.5, 0.5);
  spr.scale.set(sc, sc);
  spr.position.set(w / 2, h / 2);
  c.addChild(spr);
  c.renderedW = tw * sc;
  c.renderedH = th * sc;
  c.frameW = w;
  c.frameH = h;
  return c;
}

/* ================= The skill ================= */
class PetalPower extends BeSkill {
  constructor() {
    super(...arguments);
    this.closed = false;
    this.textures = {};
    this.timeouts = [];
    this.tickId = null;
    this.screen = 'splash';
    this._dataDir = null; /* tests point this at a scratch folder */
    /* saved store (Knowledge folder): per-player progress + scoreboard */
    this.store = { lastPlayer: '', players: {}, scores: [], settings: {} };
    this.playerName = '';
    /* v1.2.6 sound toggles: Jibo's read-aloud voice and the music
       setting (the music build comes next; the toggle ships now,
       controls its own persisted setting, and simply has nothing
       to play yet). Each is remembered per player in
       store.settings; the session copies below are what the
       toggles on every screen show and flip. Voice defaults ON
       (the read-aloud is the feature), music defaults OFF. */
    this.voiceOn = true;
    this.musicOn = false;
    this.voiceToggleBtn = null;
    this.musicToggleBtn = null;
    /* end-screen state captured around recordResult() */
    this.endPrevBest = 0;
    this.endNewBest = false;
    this.endSpeakPending = false;
    this.verdictSpeech = '';
    /* v1.2.8: speech sequencing — bumped by every new utterance
       and by stopSpeech(), so a stale chunk chain never speaks
       over a newer screen */
    this.speechGen = 0;
    /* v1.2.25: start-screen entrance + voice-command state. The
       entrance animation is token-guarded like the speech; the
       listening loop runs only while the start screen is open. */
    this.homeAnimToken = 0;
    this.listeningActive = false;
    this.listenToken = 0;
    this.listenTurn = null;
    /* reveal / scoreboard scrolling state */
    this.revealScrolls = false;
    this.revealMaxOffset = 0;
    this.revealOffset = 0;
    this.boardConfirm = false;
    this.boardScrolls = false;
    this.boardMaxOffset = 0;
    /* start-screen geometry (the smoke test inspects these) */
    this.homeSquareBoxes = [];
    this.homeFrameBox = null;
    this.quizRestartBox = null;
    this.quizBadgeBox = null;
    this.timeBarW = 0;
    /* game state (mirrors the Charm version) */
    this.level = 1; /* level chosen on the home screen; Easy by default */
    this.questions = [];
    this.qIndex = 0;
    this.score = 0;
    this.correctCount = 0;
    this.answered = 0;
    this.secondsLeft = TIMER_SECONDS;
    this.hintUsed = false;
    this.eliminated = [];
    this.lastAnswer = null;
    this.verdict = '';
    this.quizActive = false;
    this.resultSaved = false;
    this.quitEarly = false;
    this.nameError = '';
    /* keyboard state */
    this.kbText = '';
    this.kbShift = false;
    this.kbReturn = 'home';
    this.kbKeys = [];
    /* layers + key controls (the smoke test inspects these) */
    this.splashLayer = null; this.homeLayer = null; this.howtoLayer = null;
    this.quizLayer = null; this.revealLayer = null; this.endLayer = null;
    this.boardLayer = null; this.kbLayer = null;
    this.playBtn = null; this.splashLoading = null;
    this.splashRow = null; this.splashRowBox = null;
    this.splashTextures = null; this.splashRowLoading = false;
    this.homeRowBox = null; this.howtoRowBox = null; this.quizRowBox = null;
    this.revealRowBox = null; this.endRowBox = null; this.boardRowBox = null;
    this.startBtn = null; this.nameField = null; this.homeQuitBox = null;
    this.levelBtns = {}; this.homeLevelText = ''; this.homeLevelNoteText = '';
    this.optionBtns = []; this.hintBtn = null;
    this.timeFill = null; this.timeLabel = null;
    this.nextBtn = null; this.saveScoreBtn = null;
    /* image geometry (the smoke test inspects these) */
    this.quizPhotoBox = null; this.revealPhotoBox = null;
    this.revealIllBox = null; this.revealPanelBox = null;
    /* quiz layout geometry (the smoke test inspects these too) */
    this.quizCreditBox = null; this.timeBarBox = null; this.timeLabelBox = null;
    this.quizCountBox = null; this.quizScoreBox = null; this.quizQuitBox = null;
    this.quizCountText = null;
    this.revealWasBox = null; this.revealIllCapBox = null; this.revealPhotoCapBox = null;
  }

  res(rel) {
    try { return jibo.utils.PathUtils.getAssetUri(rel, this.assetPack); }
    catch (e) { return 'file://' + path.join(__dirname, rel); }
  }

  later(fn, ms) { const id = setTimeout(fn, ms); this.timeouts.push(id); return id; }

  open(result) {
    const self = this;
    this.closed = false;
    if (this.view) return; /* already open (framework refresh) */
    PIXI = global.PIXI;
    const views = jibo.face && jibo.face.views;
    if (!views || !views.createView || !views.changeView || !PIXI) {
      this.exit({ noElementsOfSurprise: true });
      return;
    }
    this.view = views.createView('View', {
      viewConfig: { type: 'View', id: 'petal-power', category: 'gui', ignoreSwipeDown: true, transitionStageOnly: true },
      componentConfigs: []
    });
    if (!this.view) { this.exit({ noElementsOfSurprise: true }); return; }
    /* Keep this skill's own screens stacked as one view, the way the
       working skills do — without it the framework's view-snapshot
       stack pops swipe-down back to a previous screen instead of
       leaving the skill. */
    try { this.view.viewStateStacked = true; } catch (e) {}
    this.view.addAction(views.ActionData.CALLBACK, { callback: function () {
      self.exit({ noElementsOfSurprise: true });
    } }, true, false, views.GESTURE.SWIPE_DOWN);
    views.changeView({ addView: this.view, transitionOpen: views.TRANSITION.IN, transitionClose: views.TRANSITION.OUT },
      function () {},
      function () {},
      function () {
        if (self.closed) return;
        self.buildStage();
        self.loadStore();
        self.playerName = self.store.lastPlayer || '';
        self.applySettingsFor(self.playerName);
        self.showSplash();
        self.tickId = setInterval(function () { self.tick(); }, 100);
      });
  }

  close(done) {
    this.closed = true;
    this.quizActive = false;
    /* v1.2.25: a live listening turn must not outlive the skill,
       and any speech in flight stops with it */
    this.stopHomeListening();
    this.stopSpeech();
    if (this.tickId) { clearInterval(this.tickId); this.tickId = null; }
    if (this.animId) { clearInterval(this.animId); this.animId = null; }
    this.timeouts.forEach(function (id) { clearTimeout(id); });
    this.timeouts = [];
    const finish = function () { done(); };
    this.view = null;
    try {
      jibo.face.views.changeView({ removeAll: true, leaveEmpty: true }, finish, finish);
    } catch (e) { finish(); }
  }

  quitSkill() { this.exit({ noElementsOfSurprise: true }); }

  /* ---------- saved names, progress and scores: the Knowledge folder ---------- */
  dataDir() {
    if (this._dataDir) return this._dataDir;
    const name = (this.assetPack || '@be/petal-power').slice(4);
    return path.join('/opt/jibo/Knowledge', name);
  }
  storePath() { return path.join(this.dataDir(), 'petal-power.json'); }

  loadStore() {
    let data = null;
    try { data = JSON.parse(fs.readFileSync(this.storePath(), 'utf8')); } catch (e) {}
    if (data && typeof data === 'object') {
      this.store = {
        lastPlayer: data.lastPlayer || '',
        players: data.players || {},
        scores: Array.isArray(data.scores) ? data.scores : [],
        settings: (data.settings && typeof data.settings === 'object') ? data.settings : {}
      };
    }
  }

  /* ---------- v1.2.6 sound: voice read-aloud + music setting ---------- */
  /* The current player's remembered toggle settings, applied to
     the session. Unknown players get the defaults. */
  applySettingsFor(name) {
    const s = name ? this.store.settings[name] : null;
    this.voiceOn = s && typeof s.voice === 'boolean' ? s.voice : true;
    this.musicOn = s && typeof s.music === 'boolean' ? s.music : false;
  }

  persistSettings() {
    const name = (this.playerName || '').trim();
    if (!name) return; /* session-only until a name exists */
    this.store.settings[name] = { voice: this.voiceOn, music: this.musicOn };
    this.saveStore();
  }

  /* Read text aloud. v1.2.8: the calls the 5x1 docs give —
     jibo.embodied.speech.speak() first (Jibo's own voice, with
     his movement), jibo.tts.speak() (plain voice) as the
     fallback. v1.2.6/v1.2.7 called tts.say / jibo.say, which do
     not exist on 5x1, so the guarded code silently did nothing
     and no reading was ever heard (Miraenda's Dec 21 test).
     Long text is split into chunks of about 450 characters on
     sentence boundaries — the docs' guidance, and what Jibo's
     own skills do — spoken one after another; a newer screen's
     utterance, or muting, supersedes the chain. Every path is
     still guarded: speech must never break the game. */
  speak(text) {
    if (!this.voiceOn || !text) return;
    const gen = ++this.speechGen;
    const chunks = splitSpeech(text);
    const self = this;
    let i = 0;
    const next = function () {
      if (i >= chunks.length) return;
      if (!self.voiceOn || gen !== self.speechGen) return;
      const chunk = chunks[i++];
      self.speakChunk(chunk).then(next, next);
    };
    next();
  }

  speakChunk(text) {
    try {
      const es = jibo.embodied && jibo.embodied.speech;
      if (es && typeof es.speak === 'function') {
        return Promise.resolve(es.speak(escapeEsml(text))).catch(function () {});
      }
      if (jibo.tts && typeof jibo.tts.speak === 'function') {
        return Promise.resolve(jibo.tts.speak(text)).catch(function () {});
      }
    } catch (e) { /* speech must never break the game */ }
    return Promise.resolve();
  }

  stopSpeech() {
    this.speechGen++;
    try {
      const es = jibo.embodied && jibo.embodied.speech;
      if (es && typeof es.stop === 'function') es.stop();
    } catch (e) { /* guarded, like speak() */ }
    try {
      if (jibo.tts && typeof jibo.tts.stop === 'function') jibo.tts.stop();
    } catch (e) { /* guarded, like speak() */ }
  }

  /* ---------- v1.2.25: the start-screen greeting ---------- */
  /* Once the entrance has settled, a returning player is
     greeted by name — exactly this and nothing more. Silent
     when no name is saved, and silent when the voice toggle is
     off (speak() itself checks that). Called once per animated
     arrival, from the entrance's last frame. */
  maybeGreet() {
    if (this.closed || this.screen !== 'home') return;
    const name = (this.playerName || '').trim();
    if (!name) return;
    this.speak('Petal Power, the flower trivia game. Welcome back, ' + name + '.');
  }

  /* ---------- v1.2.25: voice commands on the start screen ----------
     The 5x1 listening API (docs.5x1.com/skills/api/listening):
     while a skill's screen is open it may run local listening
     turns with jibo.jetstream.startLocalTurn(); the manifest
     carries the microphone permission. Custom skills cannot
     ship server-side intent rules, so the transcript is matched
     here, on the words Jibo heard. Turns loop while the start
     screen is open; leaving it (showLayer) or closing the skill
     cancels the live turn. Everything is feature-detected and
     guarded: without the listening API the game plays by touch
     exactly as before. */
  startHomeListening() {
    if (this.listeningActive || this.closed) return;
    if (this.screen !== 'home') return;
    const jt = jibo.jetstream;
    if (!jt || typeof jt.startLocalTurn !== 'function') return;
    this.listeningActive = true;
    const token = ++this.listenToken;
    this.runListenTurn(token);
  }

  runListenTurn(token) {
    const self = this;
    if (!this.listeningActive || token !== this.listenToken || this.closed || this.screen !== 'home') return;
    let turn = null;
    try {
      turn = jibo.jetstream.startLocalTurn({
        nluRules: ['launch'],
        ignoreGlobalRules: true,
        hintPhrases: ['start', 'start easy', 'start medium', 'start hard',
          'quit', 'scoreboard', 'how to', 'how to play', 'help',
          'name', 'add name', 'change name', 'mute', 'mute audio', 'mute music',
          'easy', 'medium', 'hard'],
        sosTimeout: 5,
        maxSpeechTimeout: 10
      });
    } catch (e) { this.listeningActive = false; return; }
    if (!turn || !turn.promise) { this.listeningActive = false; return; }
    this.listenTurn = turn;
    Promise.resolve(turn.promise).then(function (result) {
      if (token !== self.listenToken) return;
      self.listenTurn = null;
      let text = '';
      try {
        if (result && result.result && result.result.asr && result.result.asr.text) text = result.result.asr.text;
        else if (result && result.asr && result.asr.text) text = result.asr.text;
      } catch (e) { text = ''; }
      /* nobody speaking resolves SUCCEEDED with empty text:
         no command — just listen again */
      if (text) self.handleVoiceCommand(text);
      if (self.listeningActive && token === self.listenToken && !self.closed && self.screen === 'home') {
        self.later(function () { self.runListenTurn(token); }, 250);
      }
    }, function () {
      if (token !== self.listenToken) return;
      self.listenTurn = null;
      if (self.listeningActive && !self.closed && self.screen === 'home') {
        self.later(function () { self.runListenTurn(token); }, 600);
      }
    });
  }

  stopHomeListening() {
    this.listeningActive = false;
    this.listenToken++;
    if (this.listenTurn) {
      try { this.listenTurn.cancel(); } catch (e) { /* guarded, like speak() */ }
      this.listenTurn = null;
    }
  }

  /* The commands, matched on the heard words. They do exactly
     what the same taps do, and listening only runs on the start
     screen, so a command can never fire mid-game. */
  handleVoiceCommand(rawText) {
    if (this.closed || this.screen !== 'home') return;
    const raw = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const t = raw.toLowerCase().replace(/[.!?]+$/, '');
    /* the name commands first — they carry the player's words
       after them, kept in the player's own casing */
    const nm = raw.match(/^(add name|change name|name)\s+(.+)$/i);
    if (nm) {
      const newName = nm[2].trim().replace(/[.!?]+$/, '').slice(0, 24);
      if (newName) this.setNameFromVoice(newName);
      return;
    }
    if (t === 'mute audio') { if (this.voiceOn) this.toggleVoice(); return; }
    if (t === 'mute music') { if (this.musicOn) this.toggleMusic(); return; }
    if (t === 'mute') {
      if (this.voiceOn) this.toggleVoice();
      if (this.musicOn) this.toggleMusic();
      return;
    }
    if (t === 'start easy') { this.level = 1; this.startGame(); return; }
    if (t === 'start medium') { this.level = 2; this.startGame(); return; }
    /* Hard has no roster yet: "start hard" does what tapping
       the disabled Hard button does — nothing */
    if (t === 'start hard') return;
    if (t === 'start') { this.level = 1; this.startGame(); return; }
    if (t === 'quit') { this.quitSkill(); return; }
    if (t === 'scoreboard') { this.showBoard(false); return; }
    if (t === 'how to' || t === 'how to play' || t === 'help') { this.showHowto(); return; }
  }

  /* "name <name>" and its kin: the name is set exactly as the
     keyboard's Done sets it — remembered at once, with this
     session's sound settings kept under it — and the start
     screen is rebuilt settled so the new name shows. */
  setNameFromVoice(newName) {
    this.playerName = newName;
    this.store.lastPlayer = newName;
    if (!this.store.settings) this.store.settings = {};
    this.store.settings[newName] = { voice: this.voiceOn, music: this.musicOn };
    this.saveStore();
    this.showHome(true);
  }

  toggleVoice() {
    this.voiceOn = !this.voiceOn;
    if (!this.voiceOn) this.stopSpeech(); /* muting bites at once */
    this.persistSettings();
    this.redrawScreen();
  }

  toggleMusic() {
    this.musicOn = !this.musicOn;
    /* No music ships in v1.2.6: the toggle only moves the
       setting (and, later, the playback hook). Nothing to start
       or stop, and nothing that can error. */
    this.persistSettings();
    this.redrawScreen();
  }

  /* Rebuild whichever screen is showing (screens are pure
     functions of state in this skill, so a toggle tap simply
     re-runs the current screen's builder). */
  redrawScreen() {
    switch (this.screen) {
      case 'splash': this.showSplash(); break;
      /* a toggle tap is not a new visit: the start screen is
         rebuilt already settled, with no entrance replay */
      case 'home': this.showHome(true); break;
      case 'howto': this.showHowto(); break;
      case 'quiz': this.buildQuiz(); this.showLayer('quiz'); break;
      case 'reveal': this.showReveal(); break;
      case 'end': this.showEnd(); break;
      case 'board': this.showBoard(this.boardConfirm); break;
      default: break; /* keyboard: no toggles there */
    }
  }

  /* The speaker + music-note toggle pair, side by side in the
     free space each screen already has (nothing in the approved
     layouts moves). 64x64 each — a firm fingertip target. The
     icon is drawn in vector shapes: a speaker with sound waves
     (voice on), a speaker with a red slash (muted), a music note
     (music on), a note with a red slash (music off).
     PLACEMENT IS ONE CONSTANT: TOGGLE_SPOTS below gives, for
     every screen, the pair's top-left corner — the same anchor
     logic everywhere (speaker left, music right, pair extends
     136x64 down-right from the spot). Moving the toggles on any
     screen is a one-line change to that table. */
  makeSoundToggles(layer, screenKey) {
    const self = this;
    const spot = TOGGLE_SPOTS[screenKey] || TOGGLE_SPOTS.home;
    const x = spot[0], y = spot[1];
    const vertical = !!TOGGLE_VERTICAL[screenKey];
    this.voiceToggleBtn = this.makeToggleButton(true, this.voiceOn, function () { self.toggleVoice(); });
    this.voiceToggleBtn.position.set(x + 32, y + 32);
    layer.addChild(this.voiceToggleBtn);
    this.musicToggleBtn = this.makeToggleButton(false, this.musicOn, function () { self.toggleMusic(); });
    this.musicToggleBtn.position.set(vertical ? x + 32 : x + 104, vertical ? y + 104 : y + 32);
    layer.addChild(this.musicToggleBtn);
    this.togglePairBox = vertical
      ? { x: x, y: y, w: 64, h: 136, screen: screenKey }
      : { x: x, y: y, w: 136, h: 64, screen: screenKey };
    return this.togglePairBox;
  }

  makeToggleButton(isVoice, on, onTap) {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.lineStyle(2, GOLD, 1);
    g.beginFill(PAPER); roundRect(g, -32, -32, 64, 64, 14); g.endFill();
    c.addChild(g);
    const icon = new PIXI.Graphics();
    const col = on ? PURPLE : DIM;
    if (isVoice) {
      /* speaker body + cone */
      icon.beginFill(col);
      icon.drawRect(-16, -5, 7, 10);
      icon.drawPolygon([-9, -5, 3, -14, 3, 14, -9, 5]);
      icon.endFill();
      if (on) {
        icon.lineStyle(3, col, 1);
        icon.arc(6, 0, 9, -0.9, 0.9);
        icon.arc(6, 0, 16, -0.9, 0.9);
      }
    } else {
      /* music note: two heads, stems and a beam */
      icon.beginFill(col);
      icon.drawCircle(-8, 10, 6);
      icon.drawCircle(12, 7, 6);
      icon.drawRect(-3, -12, 3.5, 22);
      icon.drawRect(17, -15, 3.5, 22);
      icon.drawPolygon([-3, -12, 20.5, -15, 20.5, -7, -3, -4]);
      icon.endFill();
    }
    if (!on) {
      icon.lineStyle(4, QUIT_RED, 1);
      icon.moveTo(-17, 15); icon.lineTo(17, -15);
    }
    c.addChild(icon);
    c.boxW = 64; c.boxH = 64;
    c.toggleIsVoice = isVoice;
    c.toggleOn = on;
    c.interactive = true; c.buttonMode = true;
    c.hitArea = new PIXI.Rectangle(-32, -32, 64, 64);
    c.on('pointerdown', function () { c.scale.set(0.94, 0.94); });
    c.on('pointerup', function () { c.scale.set(1, 1); });
    c.on('pointerupoutside', function () { c.scale.set(1, 1); });
    c.on('pointertap', onTap);
    return c;
  }

  saveStore() {
    try {
      try { fs.mkdirSync(this.dataDir()); } catch (e) { /* already there */ }
      fs.writeFileSync(this.storePath(), JSON.stringify(this.store));
    } catch (e) { /* a failed save must never break the game */ }
  }

  playerProgress(name) {
    return this.store.players[name] || null;
  }

  /* Record a finished or quit run: scoreboard row (only when at least
     one question was answered) + the player's saved progress. */
  recordResult() {
    if (this.resultSaved) return;
    const name = (this.playerName || '').trim();
    if (!name || this.answered < 1) return;
    this.resultSaved = true;
    const seen = {};
    const prev = this.playerProgress(name);
    if (prev && prev.seen) prev.seen.forEach(function (id) { seen[id] = true; });
    this.questions.slice(0, this.answered).forEach(function (q) { seen[q.flower.id] = true; });
    const seenList = Object.keys(seen);
    this.store.players[name] = {
      bestScore: Math.max(prev ? prev.bestScore || 0 : 0, this.score),
      gamesPlayed: (prev ? prev.gamesPlayed || 0 : 0) + 1,
      totalCorrect: (prev ? prev.totalCorrect || 0 : 0) + this.correctCount,
      totalAnswered: (prev ? prev.totalAnswered || 0 : 0) + this.answered,
      seen: seenList
    };
    this.store.scores.push({
      playerName: name, score: this.score, correct: this.correctCount,
      total: this.quitEarly ? this.answered : this.questions.length,
      when: Date.now()
    });
    this.store.scores.sort(function (a, b) { return b.score - a.score; });
    if (this.store.scores.length > 50) this.store.scores = this.store.scores.slice(0, 50);
    this.store.lastPlayer = name;
    this.saveStore();
  }

  sortedScores() {
    return this.store.scores.slice().sort(function (a, b) { return b.score - a.score; });
  }

  /* ---------- textures ---------- */
  loadTextures(done) {
    const self = this;
    const loader = new PIXI.loaders.Loader();
    FLOWERS.forEach(function (f) {
      loader.add('photo-' + f.id, self.res(f.photoFile));
      loader.add('ill-' + f.id, self.res(f.illFile));
      /* v1.2.6: the guess screen shows the flower's approved
         reframed quiz tile (510x500, whole flower, no blur) */
      loader.add('quiz-' + f.id, self.res('quiz/' + f.id + '.jpg'));
    });
    /* v1.2.6: the pre-rendered flower-row tiles (three heights).
       v1.2.8: the start screen's banner-artwork frame is gone
       (a plain gold divider line instead), so frame.png is no
       longer loaded or shipped. */
    ['splash', 'tall', 'short'].forEach(function (kind) {
      SPLASH_ROW_IDS.forEach(function (id) {
        loader.add(kind + '-' + id, self.res('tiles/' + kind + '-' + id + '.png'));
      });
    });
    loader.load(function (l, resources) {
      Object.keys(resources).forEach(function (k) { self.textures[k] = resources[k].texture; });
      done();
    });
  }

  /* ---------- stage + shared drawing ---------- */
  buildStage() {
    const stage = this.view.stage;
    const bg = new PIXI.Graphics();
    bg.beginFill(BG); bg.drawRect(0, 0, W, H); bg.endFill();
    bg.beginFill(PURPLE, 0.06); bg.drawCircle(110, 30, 300); bg.endFill();
    bg.beginFill(GOLD, 0.10); bg.drawCircle(1190, 680, 320); bg.endFill();
    bg.beginFill(PURPLE, 0.05); bg.drawCircle(1160, 50, 200); bg.endFill();
    stage.addChild(bg);

    const mk = function () { const c = new PIXI.Container(); stage.addChild(c); return c; };
    this.homeLayer = mk();
    this.howtoLayer = mk();
    this.quizLayer = mk();
    this.revealLayer = mk();
    this.endLayer = mk();
    this.boardLayer = mk();
    this.kbLayer = mk();
    this.splashLayer = mk(); /* last: the splash sits on top of everything */
    this.buildSplash();
    this.showLayer('splash');
    /* The page's own HTML splash has done its job once ours is up. */
    try {
      const el = document.getElementById('splash');
      if (el) el.style.display = 'none';
    } catch (e) {}
  }

  showLayer(name) {
    this.screen = name;
    /* v1.2.25: leaving the start screen ends its entrance
       animation and its listening loop, wherever the player
       went (game, scoreboard, how to play, keyboard, exit) */
    if (name !== 'home') {
      this.homeAnimToken++;
      this.stopHomeListening();
    }
    const map = { splash: this.splashLayer, home: this.homeLayer, howto: this.howtoLayer,
      quiz: this.quizLayer, reveal: this.revealLayer, end: this.endLayer,
      board: this.boardLayer, kb: this.kbLayer };
    Object.keys(map).forEach(function (k) { if (map[k]) map[k].visible = (k === name); });
  }

  /* A pill/rect button: returns the container; label kept on .labelText
     so screens (and the smoke test) can read and restyle it. */
  makeButton(w, h, opts) {
    opts = opts || {};
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    if (opts.border) g.lineStyle(opts.borderW || 2, opts.border, 1);
    g.beginFill(opts.fill === undefined ? PURPLE : opts.fill);
    roundRect(g, -w / 2, -h / 2, w, h, opts.radius || 14);
    g.endFill();
    c.addChild(g);
    const t = makeText(opts.label || '', opts.labelSize || 26, opts.labelColor === undefined ? CREAM : opts.labelColor,
      { font: opts.font || FONT_HEAD, wrap: opts.wrap || 0, align: 'center', weight: opts.weight || 'bold' });
    if (opts.wrap) { t.anchor.set(0.5, 0.5); }
    c.addChild(t);
    c.labelText = t;
    c.btnFill = opts.fill === undefined ? PURPLE : opts.fill;
    c.boxW = w; c.boxH = h;
    if (opts.onTap) {
      c.interactive = true; c.buttonMode = true;
      c.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      c.on('pointerdown', function () { c.scale.set(0.97, 0.97); });
      c.on('pointerup', function () { c.scale.set(1, 1); });
      c.on('pointerupoutside', function () { c.scale.set(1, 1); });
      c.on('pointertap', opts.onTap);
    }
    return c;
  }

  panel(x, y, w, h, fill, border) {
    const g = new PIXI.Graphics();
    if (border) g.lineStyle(2, border, 1);
    g.beginFill(fill); roundRect(g, x, y, w, h, 14); g.endFill();
    return g;
  }

  /* ---------- splash ---------- */
  buildSplash() {
    const self = this;
    const layer = this.splashLayer;
    clearLayer(layer);
    const bg = new PIXI.Graphics();
    bg.beginFill(PURPLE_DEEP); bg.drawRect(0, 0, W, H); bg.endFill();
    bg.beginFill(PURPLE, 0.55); bg.drawCircle(150, 60, 320); bg.endFill();
    bg.beginFill(PURPLE_MID, 0.35); bg.drawCircle(1180, 640, 300); bg.endFill();
    layer.addChild(bg);
    this.decorateSplashRow(layer);

    /* v1.2.6 (splash rev 14, approved): the taller flower row
       (153x192 at y 18) ends at y 210, right above the title
       block; the tagline is hers — "four choices", "How many
       can you guess?" — and there is NO "Easy level" line. */
    const kicker = makeText('The Flower Trivia Game', 26, GOLD, { font: FONT_BODY, weight: 'normal' });
    kicker.position.set(640, 262);
    layer.addChild(kicker);
    const title = makeText('Petal Power', 92, CREAM);
    title.position.set(640, 336);
    layer.addChild(title);
    const rule = new PIXI.Graphics();
    rule.beginFill(GOLD); rule.drawRect(560, 392, 160, 5); rule.endFill();
    layer.addChild(rule);
    const sub = makeText('Ten flowers, four choices, thirty seconds each. How many can you guess?', 28, LILAC,
      { font: FONT_BODY, weight: 'normal', wrap: 900, lineHeight: 38 });
    /* top-anchored so the first wrapped line sits at y 427 (rev 14) */
    sub.anchor.set(0.5, 0);
    sub.position.set(640, 408);
    layer.addChild(sub);

    this.playBtn = this.makeButton(320, 88, { fill: GOOD, label: 'Play', labelSize: 38, labelColor: WHITE,
      onTap: function () { self.onPlayTap(); } });
    this.playBtn.position.set(640, 552);
    layer.addChild(this.playBtn);

    this.splashLoading = makeText('Loading the garden…', 28, LILAC_DIM, { font: FONT_BODY, weight: 'normal' });
    this.splashLoading.position.set(640, 552);
    this.splashLoading.visible = false;
    layer.addChild(this.splashLoading);

    /* v1.2.6: the sound toggles live on every screen — on the
       splash they sit in the empty bottom-right corner. */
    this.makeSoundToggles(layer, 'splash');
  }

  /* The flower row across the top of the splash. The splash itself
     is always drawn first, with no art at all; the row's eight
     illustrations are the splash's own decoration and load a moment
     later, into the splash that is already up. The garden itself —
     every photo and illustration the game uses — still loads only
     after Play is tapped. */
  decorateSplashRow(layer) {
    if (this.splashTextures) { this.addSplashRow(layer); return; }
    if (this.splashRowLoading) return;
    this.splashRowLoading = true;
    const self = this;
    this.later(function () { self.loadSplashRow(); }, 40);
  }

  loadSplashRow() {
    const self = this;
    const loader = new PIXI.loaders.Loader();
    SPLASH_ROW_IDS.forEach(function (id) {
      loader.add('splashrow-' + id, self.res('tiles/splash-' + id + '.png'));
    });
    loader.load(function (l, resources) {
      self.splashRowLoading = false;
      if (self.closed) return;
      self.splashTextures = {};
      Object.keys(resources).forEach(function (k) { self.splashTextures[k] = resources[k].texture; });
      if (self.screen === 'splash' && self.splashLayer) self.addSplashRow(self.splashLayer);
    });
  }

  /* The flower row: eight pre-rendered pastel tiles (v1.2.6)
     running edge to edge across the top — the first tile starts
     at x 0 and the last ends at the screen's right edge, each
     with its gold frame drawn over it, inset so the whole 3px
     line sits inside the tile. texFor(id) supplies the tile
     texture — the splash has its own early-loaded set; every
     later screen uses the game's loaded tiles. Returns the row
     container and its geometry (the smoke test inspects it). */
  buildFlowerRow(kind, tileH, yTop, texFor) {
    const row = new PIXI.Container();
    const totalW = SPLASH_ROW_IDS.length * ROW_TILE_W + (SPLASH_ROW_IDS.length - 1) * ROW_GAP;
    const startX = Math.round((W - totalW) / 2);
    let x = startX;
    const tiles = [];
    SPLASH_ROW_IDS.forEach(function (id) {
      const spr = new PIXI.Sprite(texFor(id) || PIXI.Texture.EMPTY);
      spr.position.set(x, yTop);
      row.addChild(spr);
      const frame = new PIXI.Graphics();
      frame.lineStyle(3, GOLD, 1);
      roundRect(frame, x + 1.5, yTop + 1.5, ROW_TILE_W - 3, tileH - 3, 10);
      row.addChild(frame);
      tiles.push({ id: id, x: x, y: yTop, w: ROW_TILE_W, h: tileH, tex: kind + '-' + id });
      x += ROW_TILE_W + ROW_GAP;
    });
    return { row: row, box: { x: startX, y: yTop, w: totalW, h: tileH, tiles: tiles } };
  }

  addSplashRow(layer) {
    if (this.splashRow && this.splashRow.parent === layer) return;
    const self = this;
    const built = this.buildFlowerRow('splash', SPLASH_ROW_H, SPLASH_ROW_Y, function (id) {
      return self.splashTextures['splashrow-' + id];
    });
    layer.addChild(built.row);
    this.splashRow = built.row;
    this.splashRowBox = built.box;
  }

  /* The row the other screens wear across the top — 'tall'
     (153x191) on start / how-to / scoreboard, 'short' (153x136)
     on guess / results / end; the screen's own content is laid
     out below it, so the row never covers a title, a button or
     a picture. */
  addFlowerRow(layer, kind) {
    const self = this;
    const tall = kind === 'tall';
    const built = this.buildFlowerRow(kind, tall ? TALL_ROW_H : SHORT_ROW_H, tall ? TALL_ROW_Y : SHORT_ROW_Y,
      function (id) { return self.textures[kind + '-' + id]; });
    this.lastRowObj = built.row;
    layer.addChild(built.row);
    return built.box;
  }

  showSplash() { this.buildSplash(); this.showLayer('splash'); }

  onPlayTap() {
    const self = this;
    if (this.playBtn) this.playBtn.visible = false;
    if (this.splashLoading) this.splashLoading.visible = true;
    /* No flower art loads until the splash is up and Play is tapped;
       only then does the garden load, and the home screen follows. */
    this.later(function () {
      if (self.closed) return;
      self.loadTextures(function () {
        if (self.closed) return;
        self.showHome();
      });
    }, 60);
  }

  /* The flowers a level plays with: Easy is the common set,
     Medium the uncommon set added in v1.2.0. */
  poolForLevel(level) {
    return FLOWERS.filter(function (f) { return f.level === level; });
  }

  /* Picking a level on the home screen just re-shows home with
     the choice applied — the level line and its note follow the
     chosen pool, and Start plays that pool. Session-only: the
     next launch opens on Easy again. */
  setLevel(level) {
    /* Only Easy and Medium exist. The Hard button on the start
       screen is present but non-selectable (v1.2.6) — it has no
       tap handler, and this guard keeps it that way: a Hard game
       can never be started. */
    if (level !== 1 && level !== 2) return;
    if (this.level === level) return;
    this.level = level;
    this.showHome(true); /* already on the start screen: no entrance replay */
  }

  /* ---------- home (start) screen ---------- */
  /* v1.2.6, laid out exactly as the approved mocks (start rev 33
     normal name, rev 34 the 24-character name): tall flower row;
     centred title block, unmoved; "Swipe down on any / screen to
     leave" top-left under the flowers; both columns starting
     level under the gold rule at y 354. The LEFT column (welcome
     box, "?" and trophy squares, Quit) is set off from the rest
     by a plain gold divider line (v1.2.8 — the banner-artwork
     frame that used to wrap it is gone, at Miraenda's word).
     The RIGHT column holds the name
     field (560 wide, edge-aligned with Start), the three level
     buttons with their descriptions, and Start pulled up one
     line. A long name wraps inside the welcome box, the box
     grows, and the squares shrink 132x120 -> 132x96 as the
     guard, so Quit never runs off the 720px screen.
     v1.2.25: the layout above is the BASE layout. Every arrival
     plays the entrance (see the foot of this method): the
     content is built at its base positions, each moving part
     registers its FINAL (expanded) position, and the entrance
     interpolates base -> final. The geometry boxes recorded
     here describe the FINAL layout — where the screen settles.
     showHome(true) builds the screen already settled (toggle
     redraws, level picks, keyboard returns: not new visits). */
  showHome(instant) {
    const self = this;
    const layer = this.homeLayer;
    clearLayer(layer);
    this.homeAnimToken++;
    const animToken = this.homeAnimToken;
    if (this.animId) { clearInterval(this.animId); this.animId = null; }
    this.homeRowBox = this.addFlowerRow(layer, 'tall');
    const rowObj = this.lastRowObj;

    /* the expanded layout's fixed points (approved preview,
       Dec 21): the title block keeps a real top margin (Jibo's
       shadow covers the very top of his screen), the columns
       start higher, and the gaps between the parts grow */
    const F_COL_TOP = 262;      /* welcome box top / name label */
    const F_QUIT_TOP = 568;     /* Quit top; its centre, 610, is level with Start */
    const F_FIELD_CY = 318, F_BTN_CY = 442, F_DESC_Y = 500, F_START_CY = 610;
    const movers = [];
    const reg = function (obj, finalY) {
      movers.push({ o: obj, y0: obj.position.y, y1: finalY });
      return obj;
    };

    const kicker = makeText('The Flower Trivia Game', 24, GOLD_DEEP, { font: FONT_BODY, weight: 'normal' });
    kicker.position.set(640, 225);
    layer.addChild(reg(kicker, 80));
    const title = makeText('Petal Power', 80, PURPLE);
    title.position.set(640, 285);
    layer.addChild(reg(title, 140));
    const rule = new PIXI.Graphics();
    rule.beginFill(GOLD); rule.drawRect(560, 335, 160, 5); rule.endFill();
    layer.addChild(reg(rule, -145)); /* drawn at y 335: settles at 190 */
    /* The "Ten flowers…" line lives on the splash only —
       Miraenda asked for it not to repeat here. */

    const swipe1 = makeText('Swipe down on any', 20, DIM, { font: FONT_BODY, weight: 'normal' });
    swipe1.anchor.set(0, 0.5);
    swipe1.position.set(40, 223);
    layer.addChild(reg(swipe1, 73));
    const swipe2 = makeText('screen to leave', 20, DIM, { font: FONT_BODY, weight: 'normal' });
    swipe2.anchor.set(0, 0.5);
    swipe2.position.set(40, 248);
    layer.addChild(reg(swipe2, 98));

    const COL_TOP = 354;
    const name = (this.playerName || '').trim();
    const prog = name ? this.playerProgress(name) : null;
    /* the welcome box's height in either layout (it does not
       change as the screen expands — only where it sits) */
    const welLinesPre = name ? wrapLines('Welcome back, ' + name, 21, 308) : 0;
    const boxHPre = name ? 96 + 28 * (welLinesPre - 1) : 0;

    /* ---- left column, x 40..360, inside the banner frame ---- */
    /* Welcome box: "Welcome back, <name>" BOLD (the shipped code
       drew it normal weight — fixed), then the two standing
       lines regular. Drawn whenever a name exists (a named
       player who has not finished a game yet sees their zeros);
       with no name at all the squares simply start at the top
       of the column. The welcome line wraps at the box's inner
       width and the box grows a line (28px) per extra line. */
    let boxBottom = COL_TOP;
    if (name) {
      const welLines = welLinesPre;
      const boxH = boxHPre;
      boxBottom = COL_TOP + boxH;
      /* the panel rides with the column top: 354 -> 262 */
      layer.addChild(reg(this.panel(40, COL_TOP, 320, boxH, CREAM, GOLD), -(COL_TOP - F_COL_TOP)));
      const wel = makeText('Welcome back, ' + name, 21, INK, { font: FONT_BODY, weight: 'bold', wrap: 308, lineHeight: 28 });
      wel.position.set(200, COL_TOP + 23 + (welLines - 1) * 14);
      layer.addChild(reg(wel, wel.position.y - (COL_TOP - F_COL_TOP)));
      const seen = prog ? (prog.seen || []).length : 0;
      const best = prog ? (prog.bestScore || 0) : 0;
      const w2 = makeText(seen + ' of ' + FLOWERS.length + ' flowers met', 23, INK, { font: FONT_BODY, weight: 'normal' });
      w2.position.set(200, COL_TOP + 23 + welLines * 28);
      layer.addChild(reg(w2, w2.position.y - (COL_TOP - F_COL_TOP)));
      const w3 = makeText('Best score ' + best, 23, INK, { font: FONT_BODY, weight: 'normal' });
      w3.position.set(200, COL_TOP + 23 + (welLines + 1) * 28);
      layer.addChild(reg(w3, w3.position.y - (COL_TOP - F_COL_TOP)));
      this.welcomeLines = welLines;
    } else {
      this.welcomeLines = 0;
    }

    /* the "?" and trophy squares, side by side under the box.
       In the expanded layout the gap under the welcome box
       grows (14 -> 34) and the squares keep their height; with
       no name they start at the expanded column top itself. */
    const sqTop = (name ? boxBottom : COL_TOP) + (name ? 14 : 0);
    const sqH = this.welcomeLines > 1 ? 96 : 120; /* the long-name guard */
    const sqCy = sqTop + sqH / 2;
    const sqTopF = name ? F_COL_TOP + boxHPre + 34 : F_COL_TOP;
    const sqCyF = sqTopF + sqH / 2;
    this.homeSquareBoxes = [
      { x: 60, y: sqTopF, w: 132, h: sqH, cx: 126, cy: sqCyF },
      { x: 208, y: sqTopF, w: 132, h: sqH, cx: 274, cy: sqCyF }
    ];
    const howtoSq = this.makeIconSquare(132, sqH, function (g) {
      const t = makeText('?', self.welcomeLines > 1 ? 58 : 66, PURPLE);
      g.addChild(t);
    }, function () { self.showHowto(); });
    howtoSq.position.set(126, sqCy);
    layer.addChild(reg(howtoSq, sqCyF));
    const boardSq = this.makeIconSquare(132, sqH, function (g) {
      g.addChild(self.makeTrophy());
    }, function () { self.showBoard(false); });
    boardSq.position.set(274, sqCy);
    layer.addChild(reg(boardSq, sqCyF));

    /* Quit: deep red, 280 wide, 84 tall (= Start's height),
       spanning the square pair; in the expanded layout it sits
       at y 568..652, its centre (610) exactly level with Start. */
    const qTop = sqTop + sqH + 12;
    const quit = this.makeButton(280, 84, { fill: QUIT_RED, label: 'Quit', labelSize: 28, labelColor: CREAM,
      onTap: function () { self.quitSkill(); } });
    quit.position.set(200, qTop + 42);
    layer.addChild(reg(quit, F_QUIT_TOP + 42));
    this.homeQuitBox = { x: 60, y: F_QUIT_TOP, w: 280, h: 84, cx: 200, cy: F_QUIT_TOP + 42 };

    /* v1.2.8 (Miraenda, Dec 21): the gold banner-artwork frame
       around the left column is REPLACED by a plain gold divider
       line — the title rule's weight (5px) — between the left
       column and the rest of the screen, running from the
       column's top to the Quit bottom, so it follows the layout
       when a long name grows the welcome box. Approved mocks:
       build/start-noframe-goldline.png and
       build/start-noframe-goldline-longname.png. */
    /* drawn from its own top so the entrance can stretch it:
       at base it runs from the column top to the Quit bottom,
       exactly as before; expanded, it runs 262 -> 652 */
    const divH = (qTop + 84) - COL_TOP;
    const divider = new PIXI.Graphics();
    divider.beginFill(GOLD); divider.drawRect(386, 0, 5, divH); divider.endFill();
    divider.position.set(0, COL_TOP);
    layer.addChild(divider);
    this.homeDividerBox = { x: 386, y: F_COL_TOP, w: 5, h: (F_QUIT_TOP + 84) - F_COL_TOP };
    this.homeDividerAnim = { g: divider, h0: divH, top0: COL_TOP, top1: F_COL_TOP, h1: (F_QUIT_TOP + 84) - F_COL_TOP };

    /* ---- centre-right column ---- */
    const nameLabel = makeText('Your name for the scoreboard', 21, INK, { font: FONT_BODY, weight: 'bold' });
    nameLabel.anchor.set(0, 0);
    nameLabel.position.set(545, COL_TOP);
    layer.addChild(reg(nameLabel, F_COL_TOP));
    this.nameField = this.makeButton(560, 60, { fill: PAPER, border: BORDER, radius: 12,
      label: this.playerName || 'Tap to type your name',
      labelSize: 24, labelColor: this.playerName ? INK : DIM, font: FONT_BODY, weight: 'normal',
      onTap: function () { self.openKeyboard('home'); } });
    this.nameField.position.set(825, 410);
    layer.addChild(reg(this.nameField, F_FIELD_CY));

    /* level buttons: Easy / Medium / Hard, 270x80 each, 32px
       labels, the chosen one purple-filled. Hard is present but
       NON-SELECTABLE — no Hard level exists yet, so its button
       gets no tap handler and can never start a game. */
    this.levelBtns = {};
    const descs = {};
    [[1, 'Easy', 550, 'Common garden flowers everyone has met.'],
     [2, 'Medium', 835, 'Less familiar garden flowers. Scores run higher than Easy.'],
     [3, 'Hard', 1120, 'Rare garden flowers. Scores run higher than Easy.']]
    .forEach(function (spec) {
      const lv = spec[0], active = self.level === lv;
      const btn = self.makeButton(270, 80, {
        fill: active ? PURPLE : PAPER, border: active ? 0 : GOLD, borderW: 3,
        label: spec[1], labelSize: 32, labelColor: active ? CREAM : PURPLE,
        onTap: lv === 3 ? null : function () { self.setLevel(lv); }
      });
      btn.position.set(spec[2], 494);
      layer.addChild(reg(btn, F_BTN_CY));
      self.levelBtns[lv] = btn;
      descs[lv] = spec[3];
      const lines = wrapLines(spec[3], 17, 278);
      const note = makeText(spec[3], 17, DIM, { font: FONT_BODY, weight: 'normal', wrap: 278, lineHeight: 22 });
      note.position.set(spec[2], 552 + (lines - 1) * 11);
      layer.addChild(reg(note, F_DESC_Y + (lines - 1) * 11));
    });
    this.homeLevelDescs = descs;

    this.startBtn = this.makeButton(560, 84, { fill: PURPLE, label: 'Start', labelSize: 36, labelColor: CREAM,
      onTap: function () { self.startGame(); } });
    this.startBtn.position.set(825, 638);
    layer.addChild(reg(this.startBtn, F_START_CY));
    this.homeStartBox = { x: 545, y: F_START_CY - 42, w: 560, h: 84, cx: 825, cy: F_START_CY };

    /* sound toggles: top-right, in the space right of the title.
       Built at the TOGGLE_SPOTS home spot (top 218); the pair
       settles at top 88 in the expanded layout. */
    this.makeSoundToggles(layer, 'home');
    reg(this.voiceToggleBtn, this.voiceToggleBtn.position.y - 130);
    reg(this.musicToggleBtn, this.musicToggleBtn.position.y - 130);
    this.togglePairBox = { x: 1119, y: 88, w: 136, h: 64, screen: 'home' };

    /* v1.2.25 (Miraenda, Dec 21 — the approved preview): the
       start screen's entrance, played on EVERY arrival. The
       flower cards hold for a second, slide off to the right
       slowly (2.25s, easing in and out), then the content rises
       into the space they left — rising less than v1.2.24 did,
       EXPANDING as it goes (the gaps between the parts grow,
       so the screen fills more of its height) and settling
       with a soft boing. The interpolation runs base -> final
       for every registered part; the divider stretches from
       its base height to its expanded one. Once settled, the
       screen stays at the final layout and is fully live. */
    const divAnim = this.homeDividerAnim;
    const applyE = function (e) {
      movers.forEach(function (m) { m.o.position.y = m.y0 + (m.y1 - m.y0) * e; });
      if (divAnim) {
        divAnim.g.position.y = divAnim.top0 + (divAnim.top1 - divAnim.top0) * e;
        divAnim.g.scale.y = 1 + (divAnim.h1 / divAnim.h0 - 1) * e;
      }
    };
    this.showLayer('home');
    if (instant) {
      rowObj.visible = false;
      applyE(1);
    } else {
      const HOLD_MS = 1000, SLIDE_MS = 2250, RISE_MS = 1417;
      const t0 = Date.now();
      this.animId = setInterval(function () {
        if (self.closed || self.homeAnimToken !== animToken) {
          clearInterval(self.animId); self.animId = null; return;
        }
        const t = Date.now() - t0;
        if (t < HOLD_MS) {
          rowObj.position.x = 0;
          applyE(0);
        } else if (t < HOLD_MS + SLIDE_MS) {
          const p = (t - HOLD_MS) / SLIDE_MS;
          const eio = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
          rowObj.position.x = 1320 * eio;
        } else if (t < HOLD_MS + SLIDE_MS + RISE_MS) {
          rowObj.position.x = 1320;
          const p = (t - HOLD_MS - SLIDE_MS) / RISE_MS;
          /* easeOutBack, c1 = 1.2: past the mark, then settle */
          applyE(1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2));
        } else {
          rowObj.visible = false;
          applyE(1);
          clearInterval(self.animId); self.animId = null;
          self.maybeGreet();
        }
      }, 30);
    }
    /* voice commands listen while the start screen is open */
    this.startHomeListening();
  }

  /* One of the start screen's two icon squares (How to Play /
     Scoreboard): paper with a gold edge, the icon drawn into it
     by the callback (which receives a container centred on the
     square). */
  makeIconSquare(w, h, drawIcon, onTap) {
    const c = new PIXI.Container();
    const g = new PIXI.Graphics();
    g.lineStyle(3, GOLD, 1);
    g.beginFill(PAPER); roundRect(g, -w / 2, -h / 2, w, h, 20); g.endFill();
    c.addChild(g);
    drawIcon(c);
    c.boxW = w; c.boxH = h;
    if (onTap) {
      c.interactive = true; c.buttonMode = true;
      c.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      c.on('pointerdown', function () { c.scale.set(0.97, 0.97); });
      c.on('pointerup', function () { c.scale.set(1, 1); });
      c.on('pointerupoutside', function () { c.scale.set(1, 1); });
      c.on('pointertap', onTap);
    }
    return c;
  }

  /* The scoreboard square's trophy: gold cup with deep-gold
     handles, stem and base (the shape from the approved mock),
     centred on the container it is added to. */
  makeTrophy() {
    const g = new PIXI.Graphics();
    g.lineStyle(5, GOLD_DEEP, 1);
    g.arc(-28.5, -12, 14.5, Math.PI / 2, Math.PI * 1.5, false);
    g.arc(28.5, -12, 14.5, -Math.PI / 2, Math.PI / 2, false);
    g.lineStyle(2, GOLD_DEEP, 1);
    g.beginFill(GOLD);
    g.drawPolygon([-29, -29, 29, -29, 16, 4, -16, 4]);
    g.drawRect(-5, 4, 10, 16);
    g.drawRect(-19, 20, 38, 9);
    g.endFill();
    return g;
  }

  /* ---------- how to play ---------- */
  /* v1.2.6 (how-to mock rev 2, approved): full-size flower row,
     title at y 240, panel 274..618, her six paragraphs kept
     intact with the tighter spacing (line height 25, gap 4) so
     they all stay inside the panel, and the level scoring note
     added to the scoring paragraph — both sentences, always:
     Medium a third higher, Hard two thirds higher.
     v1.2.24: the flower row came off this screen (the game
     title line took its place). v1.2.25 (Miraenda, Dec 21): a
     full blank line between the paragraphs, the whole block
     moved up 14px (heading centre 134, panel 168..612,
     paragraphs from y 178, the twelve lines ending at 603),
     and the rules are READ ALOUD as the screen opens — a
     player who cannot see the screen still gets them. */
  showHowto() {
    const self = this;
    const layer = this.howtoLayer;
    clearLayer(layer);
    const arriving = this.screen !== 'howto';
    this.howtoRowBox = null;
    this.addGameTitle(layer);
    const title = makeText('How to play', 44, PURPLE);
    title.position.set(640, 134);
    layer.addChild(title);
    this.howtoTitleCy = 134;
    layer.addChild(this.panel(90, 168, 1100, 444, CREAM, 0));
    this.howtoPanelBox = { x: 90, y: 168, w: 1100, h: 444 };
    const paras = [
      'Each game shows you ' + QUESTIONS_PER_GAME + ' flowers, one at a time, as real photographs.',
      'Every flower comes with four possible guesses. Sometimes you\u2019re picking the common name, sometimes the Latin name, and the question tells you which one to guess.',
      'You have ' + TIMER_SECONDS + ' seconds per flower. A right answer scores ' + POINTS_PER_CORRECT + ' points plus ' + TIME_BONUS_PER_SECOND + ' points for every second left on the clock, so quick answers score more.' +
        ' On Medium, scores run 1 4/3 higher, to the nearest 5.' +
        ' On Hard, scores run 2/3 higher, to the nearest 5.',
      'Stuck? Tap Hint once per question: it crosses out 2 wrong answers and gives you a clue about the flower. Using it takes 50 points off that question\u2019s score.',
      'After every answer, right or wrong, you get the flower\u2019s story — gardening tips, a piece of history, and a fun fact, with its photograph credit and flower database entry.',
      'Your progress and the scoreboard live on this device, so family members can play under their own names and compete.'
    ];
    let y = 168 + 10;
    paras.forEach(function (p) {
      const t = makeText(p, 20, INK, { font: FONT_BODY, weight: 'normal', wrap: 1020, lineHeight: 25, align: 'left' });
      t.anchor.set(0, 0);
      t.position.set(130, y);
      layer.addChild(t);
      /* a full blank line (one line height) between paragraphs */
      y += wrapLines(p, 20, 1020) * 25 + 25;
    });
    this.howtoBottom = y - 25;
    const back = this.makeButton(320, 60, { fill: PURPLE, label: 'Back', labelSize: 26, labelColor: CREAM,
      onTap: function () { self.stopSpeech(); self.showHome(); } });
    back.position.set(640, 660);
    layer.addChild(back);
    this.makeSoundToggles(layer, 'howto');
    this.showLayer('howto');
    /* read the rules aloud on arrival (the voice toggle rules
       it, through speak()); a toggle redraw while already here
       does not start the reading over */
    if (arriving) this.speak(paras.join(' '));
  }

  /* Wipe the saved scores only — players' progress (flowers met)
     and the remembered name are not touched. */
  clearScores() {
    this.store.scores = [];
    this.saveStore();
  }

  /* ---------- scoreboard ---------- */
  /* v1.2.6 (board mocks rev 3 + rev 4, approved): full-size
     flower row, title at y 240, and a COMPACT cream panel that
     hugs the rows — its bottom is the last row + 40, never a
     big blank stretch — capped at y 580, past which the list
     scrolls (drag) inside the panel. DYNAMIC COLUMNS (her
     rule): in each column the "N/M right" text sits a fixed
     10px past the end of the longest name in that column, and
     the score column keeps its 98px offset from it; neither
     column ever sits left of the old fixed spot. Back and
     Clear scoreboard are 85 tall, the start page's Quit height. */
  showBoard(confirmWipe) {
    const self = this;
    const layer = this.boardLayer;
    clearLayer(layer);
    this.boardConfirm = !!confirmWipe;
    this.boardRowBox = null;
    this.addGameTitle(layer);
    this.wipeBtn = null;
    this.wipeConfirmBtn = null;
    this.wipeCancelBtn = null;
    const title = makeText('Scoreboard', 44, PURPLE);
    title.position.set(640, 148);
    layer.addChild(title);

    const PANEL_TOP = 182, FIRST_ROW = PANEL_TOP + 40, PITCH = 38;
    const scores = this.sortedScores().slice(0, 20);
    const rowsInTallCol = Math.min(10, scores.length);
    let panelBottom;
    if (!scores.length) panelBottom = PANEL_TOP + 120;
    else panelBottom = Math.min(FIRST_ROW + (rowsInTallCol - 1) * PITCH + 40, 580);
    layer.addChild(this.panel(90, PANEL_TOP, 1100, panelBottom - PANEL_TOP, CREAM, 0));
    this.boardPanelBox = { x: 90, y: PANEL_TOP, w: 1100, h: panelBottom - PANEL_TOP };

    if (!scores.length) {
      const none = makeText('No scores saved yet.', 22, DIM, { font: FONT_BODY, weight: 'normal' });
      none.position.set(640, PANEL_TOP + 60);
      layer.addChild(none);
      this.boardScrolls = false;
      this.boardMaxOffset = 0;
    } else {
      /* dynamic column anchors, per column, from measured widths */
      const nameProbe = makeText('', 22, INK, { font: FONT_BODY });
      const rightProbe = makeText('', 19, DIM, { font: FONT_BODY, weight: 'normal' });
      const longest = { 0: 0, 1: 0 }, rightW = { 0: 0, 1: 0 };
      scores.forEach(function (s, i) {
        const c = i < 10 ? 0 : 1;
        nameProbe.text = s.playerName;
        longest[c] = Math.max(longest[c], nameProbe.width);
        rightProbe.text = s.correct + '/' + s.total + ' right';
        rightW[c] = Math.max(rightW[c], rightProbe.width);
      });
      const anchors = { 0: 0, 1: 0 };
      [0, 1].forEach(function (c) {
        const x0 = c === 0 ? 140 : 700;
        anchors[c] = Math.max(x0 + 44 + longest[c] + 10 + rightW[c], x0 + 372);
      });
      this.boardAnchors = anchors;

      const contentH = rowsInTallCol * PITCH + 40; /* first-row offset + rows */
      const viewH = panelBottom - PANEL_TOP;
      this.boardScrolls = contentH > viewH;
      this.boardMaxOffset = this.boardScrolls ? contentH - viewH : 0;
      let offset = 0;
      const listC = new PIXI.Container();
      listC.position.set(0, 0);
      layer.addChild(listC);
      if (this.boardScrolls) {
        const maskG = new PIXI.Graphics();
        maskG.beginFill(0xFFFFFF); maskG.drawRect(92, PANEL_TOP + 2, 1096, viewH - 4); maskG.endFill();
        layer.addChild(maskG);
        listC.mask = maskG;
      }
      scores.forEach(function (s, i) {
        const col = i < 10 ? 0 : 1;
        const row = i % 10;
        const x0 = col === 0 ? 140 : 700;
        const y0 = FIRST_ROW + row * PITCH;
        const rank = makeText(String(i + 1), 22, GOLD_DEEP);
        rank.anchor.set(0, 0.5); rank.position.set(x0, y0);
        listC.addChild(rank);
        const nm = makeText(s.playerName, 22, INK, { font: FONT_BODY });
        nm.anchor.set(0, 0.5); nm.position.set(x0 + 44, y0);
        listC.addChild(nm);
        const rt = makeText(s.correct + '/' + s.total + ' right', 19, DIM, { font: FONT_BODY, weight: 'normal' });
        rt.anchor.set(1, 0.5); rt.position.set(anchors[col], y0);
        listC.addChild(rt);
        const sc = makeText(String(s.score), 22, PURPLE);
        sc.anchor.set(1, 0.5); sc.position.set(anchors[col] + 98, y0);
        listC.addChild(sc);
      });
      if (this.boardScrolls) {
        const drag = new PIXI.Graphics();
        drag.beginFill(0xFFFFFF, 0); drag.drawRect(90, PANEL_TOP, 1100, viewH); drag.endFill();
        drag.interactive = true;
        layer.addChild(drag);
        let dragStartY = null, dragStartOff = 0;
        const evY = function (e) { return e && e.data && e.data.global ? e.data.global.y : 0; };
        drag.on('pointerdown', function (e) { dragStartY = evY(e); dragStartOff = offset; });
        drag.on('pointermove', function (e) {
          if (dragStartY === null) return;
          offset = Math.max(0, Math.min(self.boardMaxOffset, dragStartOff + (dragStartY - evY(e))));
          listC.position.set(0, -offset);
          self.boardOffset = offset;
        });
        drag.on('pointerup', function () { dragStartY = null; });
        drag.on('pointerupoutside', function () { dragStartY = null; });
      }
      this.boardOffset = 0;
    }

    const back = this.makeButton(320, 85, { fill: PURPLE, label: 'Back', labelSize: 26, labelColor: CREAM,
      onTap: function () { self.showHome(); } });
    back.position.set(this.store.scores.length ? 420 : 640, 638);
    layer.addChild(back);
    /* Wipe control: one tap arms it, a second, different tap
       confirms — a stray tap can never empty the board. Only
       shown while there are scores to wipe. */
    if (this.store.scores.length) {
      if (confirmWipe) {
        const warn = makeText('Wipe all saved scores? Flowers met and names stay.', 19, BAD,
          { font: FONT_BODY, weight: 'normal' });
        warn.position.set(640, 586);
        layer.addChild(warn);
        this.wipeConfirmBtn = this.makeButton(400, 85, { fill: BAD, label: 'Yes, wipe the scores', labelSize: 23, labelColor: WHITE,
          onTap: function () { self.clearScores(); self.showBoard(false); } });
        this.wipeConfirmBtn.position.set(800, 638);
        layer.addChild(this.wipeConfirmBtn);
        this.wipeCancelBtn = this.makeButton(180, 85, { fill: PAPER, border: GOLD, label: 'Keep them', labelSize: 22, labelColor: PURPLE,
          onTap: function () { self.showBoard(false); } });
        this.wipeCancelBtn.position.set(1180, 638);
        layer.addChild(this.wipeCancelBtn);
      } else {
        this.wipeBtn = this.makeButton(360, 85, { fill: PAPER, border: GOLD, label: 'Clear scoreboard', labelSize: 23, labelColor: PURPLE,
          onTap: function () { self.showBoard(true); } });
        this.wipeBtn.position.set(880, 638);
        layer.addChild(this.wipeBtn);
      }
    }
    /* toggles bottom-left: clear of Back and of the wipe buttons
       too, so they stay on the board in every state */
    this.makeSoundToggles(layer, 'board');
    this.showLayer('board');
  }

  /* ---------- game flow ---------- */
  buildQuestions() {
    const levelPool = this.poolForLevel(this.level);
    const pool = shuffle(levelPool).slice(0, QUESTIONS_PER_GAME);
    return pool.map(function (flower, i) {
      const distractors = shuffle(levelPool.filter(function (f) { return f.id !== flower.id; })).slice(0, 3);
      return {
        flower: flower,
        mode: i % 2 === 0 ? 'common' : 'latin',
        options: shuffle([flower].concat(distractors))
      };
    });
  }

  startGame() {
    this.playerName = (this.playerName || '').trim();
    this.questions = this.buildQuestions();
    this.qIndex = 0;
    this.score = 0;
    this.correctCount = 0;
    this.answered = 0;
    this.resultSaved = false;
    this.quitEarly = false;
    this.nameError = '';
    this.startQuestion();
  }

  startQuestion() {
    this.secondsLeft = TIMER_SECONDS;
    this.hintUsed = false;
    this.eliminated = [];
    this.lastAnswer = null;
    this.buildQuiz();
    this.quizActive = true;
    this.showLayer('quiz');
  }

  currentQuestion() { return this.questions[this.qIndex]; }

  /* The game title line the guess screen wears (v1.2.14):
     "Petal Power" in the display font, a purple dash, then
     "The Flower Trivia Game" in deep gold, the whole line
     centred, with the little gold divider line under it.
     v1.2.24: the scoreboard and How to play wear it too
     (Miraenda, Dec 21). */
  addGameTitle(layer) {
    const titleMain = makeText('Petal Power', 44, PURPLE);
    const titleDash = makeText(' \u2014 ', 30, PURPLE, { font: FONT_BODY, weight: 'normal' });
    const titleSub = makeText('The Flower Trivia Game', 30, GOLD_DEEP, { font: FONT_BODY, weight: 'normal' });
    const titleW = titleMain.width + titleDash.width + titleSub.width;
    let titleX = 640 - titleW / 2;
    titleMain.anchor.set(0, 0.5); titleMain.position.set(titleX, 55); titleX += titleMain.width;
    titleDash.anchor.set(0, 0.5); titleDash.position.set(titleX, 55); titleX += titleDash.width;
    titleSub.anchor.set(0, 0.5); titleSub.position.set(titleX, 55);
    layer.addChild(titleMain); layer.addChild(titleDash); layer.addChild(titleSub);
    const titleRule = new PIXI.Graphics();
    titleRule.beginFill(GOLD); titleRule.drawRect(588, 92, 160, 5); titleRule.endFill();
    layer.addChild(titleRule);
    return { text: titleMain.text + titleDash.text + titleSub.text,
      ruleBox: { x: 588, y: 92, w: 160, h: 5 } };
  }

  buildQuiz() {
    const self = this;
    const layer = this.quizLayer;
    clearLayer(layer);
    /* v1.2.13: no flower row on the guess screen (Miraenda,
       Dec 21) — everything sits at the top instead */
    this.quizRowBox = null;

    /* v1.2.14: the game's title sits at the top of the guess
       screen (Miraenda, Dec 21): "Petal Power" in the display
       font, a purple dash, then "The Flower Trivia Game" in the
       start screen's deep gold — the whole line centred on the
       page — with the start screen's little gold divider line
       under it, centred on the CENTRE column, dropped down so
       it breathes. Everything else moved down to make room,
       and the centre column is centred on the photo. */
    const gt = this.addGameTitle(layer);
    this.quizTitleText = gt.text;
    this.quizRuleBox = gt.ruleBox;

    const q = this.currentQuestion();
    const f = q.flower;

    /* v1.2.6 (guess mock rev 9, approved). Centre column: the
       counter "1 / 10" (no "Flower" wording — her call), then
       the LEVEL BADGE (purple fill, gold outline, white bold
       capitals, naming the level being played), then Score,
       then Hint, then Restart, spread down the column's height. */
    const count = makeText((this.qIndex + 1) + ' / ' + this.questions.length, 26, INK, { font: FONT_BODY });
    count.position.set(QUIZ_MID_X, QUIZ_COUNT_Y);
    layer.addChild(count);
    this.quizCountBox = { x: QUIZ_MID_X - count.width / 2, y: QUIZ_COUNT_Y - 13, w: count.width, h: 26,
      cx: QUIZ_MID_X, cy: QUIZ_COUNT_Y };
    this.quizCountText = count.text;
    this.quizBadgeBox = { x: QUIZ_MID_X - 110, y: QUIZ_BADGE_Y - 26, w: 220, h: 52, cx: QUIZ_MID_X, cy: QUIZ_BADGE_Y };
    const badge = new PIXI.Graphics();
    badge.lineStyle(3, GOLD, 1);
    badge.beginFill(PURPLE); roundRect(badge, this.quizBadgeBox.x, this.quizBadgeBox.y, 220, 52, 26); badge.endFill();
    layer.addChild(badge);
    const badgeText = makeText(this.level === 2 ? 'MEDIUM' : 'EASY', 26, WHITE);
    badgeText.position.set(QUIZ_MID_X, QUIZ_BADGE_Y);
    layer.addChild(badgeText);
    this.quizBadgeText = badgeText.text;
    const score = makeText('Score ' + this.score, 26, PURPLE);
    score.position.set(QUIZ_MID_X, QUIZ_SCORE_Y);
    layer.addChild(score);
    this.quizScoreBox = { x: QUIZ_MID_X - score.width / 2, y: QUIZ_SCORE_Y - 13, w: score.width, h: 26,
      cx: QUIZ_MID_X, cy: QUIZ_SCORE_Y };
    /* Hint: gold fill (201,162,39), WHITE "Hint" label, the same
       220 width as Restart, directly above it. Once used it
       stays on screen in its used, dimmed state and the hint
       text rides the right column under the answers. */
    this.hintBtn = this.makeButton(220, 64, { fill: GOLD, label: 'Hint', labelSize: 22, labelColor: WHITE,
      onTap: this.hintUsed ? null : function () { self.useHint(); } });
    this.hintBtn.position.set(QUIZ_MID_X, QUIZ_HINT_Y);
    if (this.hintUsed) this.hintBtn.alpha = 0.55;
    layer.addChild(this.hintBtn);
    /* Restart — the guess screen's old "Quit", renamed in
       v1.2.6: it ends and records the run and returns to the
       start page (the shipped finishGame(false) behaviour). */
    const restart = this.makeButton(220, 64, { fill: QUIT_RED, label: 'Restart', labelSize: 26, labelColor: CREAM,
      onTap: function () { self.finishGame(false); } });
    restart.position.set(QUIZ_MID_X, QUIZ_RESTART_Y);
    layer.addChild(restart);
    this.quizRestartBox = { x: QUIZ_MID_X - 110, y: QUIZ_RESTART_Y - 32, w: 220, h: 64,
      cx: QUIZ_MID_X, cy: QUIZ_RESTART_Y };

    /* the countdown, over the answers column as one shifted
       block: "Timer" centred on the column (not on the bar) in
       the same size and boldness as the question header; the
       bar and the "30s" readout together span the full column
       width, edge to edge with the answer buttons. */
    const timerCaption = makeText('Timer', 30, PURPLE);
    timerCaption.position.set(TIMER_CAP_X, TIMER_CAP_Y);
    layer.addChild(timerCaption);
    this.timeCaptionText = timerCaption.text;
    this.timeCaptionSize = timerCaption.style.fontSize;
    this.timeCaptionWeight = timerCaption.style.fontWeight;
    this.timeCaptionBox = { x: TIMER_CAP_X - timerCaption.width / 2,
      y: TIMER_CAP_Y - 15, w: timerCaption.width, h: 30,
      cx: TIMER_CAP_X, cy: TIMER_CAP_Y };
    this.timeLabel = makeText(Math.ceil(this.secondsLeft) + '', 24, PURPLE);
    this.timeLabel.anchor.set(0, 0.5);
    this.timeBarW = (QUIZ_COL_X + 234) - TIMER_BAR_X - this.timeLabel.width - 12;
    const track = new PIXI.Graphics();
    track.beginFill(CREAM); roundRect(track, TIMER_BAR_X, TIMER_BAR_Y, this.timeBarW, TIMER_BAR_H, 8); track.endFill();
    layer.addChild(track);
    this.timeFill = new PIXI.Graphics();
    layer.addChild(this.timeFill);
    this.timeBarBox = { x: TIMER_BAR_X, y: TIMER_BAR_Y, w: this.timeBarW, h: TIMER_BAR_H };
    this.timeLabel.position.set(TIMER_BAR_X + this.timeBarW + 12, TIMER_BAR_Y + TIMER_BAR_H / 2);
    layer.addChild(this.timeLabel);
    this.timeLabelBox = { x: TIMER_BAR_X + this.timeBarW + 12, y: TIMER_BAR_Y + TIMER_BAR_H / 2 - 12,
      w: this.timeLabel.width, h: 24 };
    this.drawTimeBar();

    /* the photograph: the flower's approved reframed quiz tile
       (quiz/<id>.jpg, 510x500 — the whole flower centred, no
       blur anywhere), drawn full-frame in its gold frame; the
       photo's top is level with the Timer caption's top, and
       the credit line under it is fully on screen in her
       format: "Photo: <author>, <licence>, Wikimedia Commons"
       (no "via"). */
    const frame = new PIXI.Graphics();
    frame.lineStyle(3, GOLD, 1);
    roundRect(frame, QUIZ_PHOTO_X - 3, QUIZ_PHOTO_Y - 3, QUIZ_PHOTO_W + 6, QUIZ_PHOTO_H + 6, 14);
    layer.addChild(frame);
    const photo = new PIXI.Sprite(this.textures['quiz-' + f.id] || PIXI.Texture.EMPTY);
    photo.position.set(QUIZ_PHOTO_X, QUIZ_PHOTO_Y);
    photo.width = QUIZ_PHOTO_W; photo.height = QUIZ_PHOTO_H;
    layer.addChild(photo);
    this.quizPhotoSprite = photo;
    this.quizPhotoBox = { x: QUIZ_PHOTO_X, y: QUIZ_PHOTO_Y, w: QUIZ_PHOTO_W, h: QUIZ_PHOTO_H, tex: 'quiz-' + f.id };
    this.quizCreditText = 'Photo: ' + f.photoCredit + ', ' + f.photoLicense + ', Wikimedia Commons';
    const credit = makeText(this.quizCreditText, 17, DIM, { font: FONT_BODY, weight: 'normal' });
    credit.anchor.set(0, 0.5);
    credit.position.set(QUIZ_PHOTO_X, QUIZ_CREDIT_Y);
    layer.addChild(credit);
    this.quizCreditBox = { x: QUIZ_PHOTO_X, y: QUIZ_CREDIT_Y - 9, h: 18, bottom: QUIZ_CREDIT_Y + 9 };

    /* question + answers in the right-hand column */
    const ask = makeText(q.mode === 'common' ? 'What is this\nflower called?' : 'What is its Latin name?', 30, PURPLE,
      { wrap: 448, lineHeight: 38 });
    ask.position.set(QUIZ_COL_X, 228);
    this.quizAskSize = ask.style.fontSize;
    this.quizAskWeight = ask.style.fontWeight;
    layer.addChild(ask);

    this.optionBtns = [];
    q.options.forEach(function (o, i) {
      const gone = self.eliminated.indexOf(o.id) !== -1;
      const btn = self.makeButton(448, 76, {
        fill: gone ? CREAM : PAPER, border: gone ? BORDER : GOLD,
        label: q.mode === 'common' ? o.commonName : o.latinName,
        labelSize: 25, labelColor: gone ? DIM : INK, wrap: 408,
        onTap: gone ? null : function () { self.answer(o.id); }
      });
      btn.position.set(QUIZ_COL_X, 314 + i * 88);
      if (gone) {
        btn.alpha = 0.55;
        const strike = new PIXI.Graphics();
        strike.lineStyle(3, BAD, 0.8);
        strike.moveTo(-190, 0); strike.lineTo(190, 0);
        btn.addChild(strike);
      }
      btn.flowerId = o.id;
      layer.addChild(btn);
      self.optionBtns.push(btn);
    });

    /* the hint text, under the answers, once Hint is used */
    if (this.hintUsed) {
      layer.addChild(this.panel(792, 628, 448, 66, CREAM, 0));
      const hintText = makeText('Hint: ' + f.hint, 20, INK, { font: FONT_BODY, weight: 'normal', wrap: 416, lineHeight: 24 });
      hintText.position.set(QUIZ_COL_X, 661);
      layer.addChild(hintText);
    }

    /* sound toggles in the free space under Restart */
    this.makeSoundToggles(layer, 'quiz');
  }

  drawTimeBar() {
    if (!this.timeFill) return;
    const bw = this.timeBarW || 380;
    const pct = Math.max(0, Math.min(1, this.secondsLeft / TIMER_SECONDS));
    const g = this.timeFill;
    g.clear();
    g.beginFill(pct <= 0.25 ? BAD : GOLD);
    roundRect(g, TIMER_BAR_X, TIMER_BAR_Y, Math.max(16, bw * pct), TIMER_BAR_H, 8);
    g.endFill();
    if (this.timeLabel) this.timeLabel.text = Math.ceil(this.secondsLeft) + '';
  }

  tick() {
    if (this.closed || !this.quizActive || this.screen !== 'quiz') return;
    this.secondsLeft -= 0.1;
    if (this.secondsLeft <= 0) {
      this.secondsLeft = 0;
      this.drawTimeBar();
      this.answer(null);
      return;
    }
    this.drawTimeBar();
  }

  useHint() {
    if (this.hintUsed || !this.quizActive) return;
    this.hintUsed = true;
    const q = this.currentQuestion();
    const wrong = shuffle(q.options.filter(function (o) { return o.id !== q.flower.id; }));
    this.eliminated = [wrong[0].id, wrong[1].id];
    this.buildQuiz();
  }

  answer(pickedId) {
    if (!this.quizActive) return;
    this.quizActive = false;
    const q = this.currentQuestion();
    const correct = pickedId === q.flower.id;
    let gained = correct ? POINTS_PER_CORRECT + Math.ceil(this.secondsLeft) * TIME_BONUS_PER_SECOND : 0;
    /* v1.2.0 (Miraenda): Medium scores a third more than Easy —
       base points and time bonus alike — with every value kept
       a multiple of 5, as all the game's points are: a third
       more, then rounded to the nearest 5. */
    if (correct && this.level === 2) gained = Math.round(gained * 4 / 3 / 5) * 5;
    if (correct && this.level === 3) gained = Math.round(gained * 5 / 3 / 5) * 5;
    /* v1.2.18 (Miraenda, Dec 21): using the hint takes 50 points
       off the question's score — a flat 50 off the level-scaled
       total (her change of the same day's halving rule) */
    if (correct && this.hintUsed) gained = Math.max(0, gained - 50);
    this.score += gained;
    if (correct) this.correctCount++;
    this.answered++;
    this.lastAnswer = { pickedId: pickedId, gained: gained };
    if (pickedId === null) this.verdict = TIMEOUT_WORD;
    else this.verdict = pickOne(correct ? RIGHT_WORDS : WRONG_WORDS);
    /* v1.2.6 read-aloud: one utterance for the results screen —
       the verdict and points, then the flower's name and its
       three facts, exactly what the screen shows. */
    const f = q.flower;
    this.verdictSpeech = this.verdict + '! ' +
      (correct ? gained + ' points. ' : '') +
      f.commonName + ' — ' + f.latinName + '. ' +
      f.practical + ' ' + f.history + ' ' + f.funFact;
    this.showReveal();
  }

  nextQuestion() {
    if (this.qIndex + 1 >= this.questions.length) {
      this.finishGame(true);
    } else {
      this.qIndex++;
      this.startQuestion();
    }
  }

  finishGame(completed) {
    this.quizActive = false;
    this.quitEarly = !completed;
    /* v1.2.6: remember the best score from BEFORE this game is
       recorded, so the end screen can tell a genuine new best. */
    const nm = (this.playerName || '').trim();
    const before = nm ? this.playerProgress(nm) : null;
    this.endPrevBest = before ? (before.bestScore || 0) : 0;
    if (this.playerName && this.answered >= 1) this.recordResult();
    this.endNewBest = !!this.resultSaved && this.score > this.endPrevBest;
    this.endSpeakPending = true;
    this.showEnd();
  }

  /* ---------- results (reveal) screen ---------- */
  /* v1.2.6 (reveal mocks rev 6 scrolling / rev 7 normal /
     rev 8 one-line scrolling, approved): short flower row;
     verdict banner with the level badge beside it; the name
     line is just "<Common> — <Latin>" (no "That was the"),
     centred over the story panel, wrapping to two lines when
     it needs them — and then the panel starts lower (top 304
     instead of 264). Photo and illustration are 200x200 in the
     left column, the credit wrapped to that column's width with
     "Wikimedia Commons" together on line 2, the illustration
     whole and uncropped on light CREAM. The story runs at 20px
     and stays there (v1.2.9 — no more shrinking); when it does
     not fit the panel SCROLLS
     (drag) with a slim PURPLE thumb and a PURPLE more-below
     arrow, the database line pinned at the panel's bottom
     outside the scroll. "Quit game" is renamed "Restart". */
  showReveal() {
    const self = this;
    const layer = this.revealLayer;
    clearLayer(layer);
    /* v1.2.13: no flower row on the results screen either
       (Miraenda, Dec 21) — the verdict banner sits at the very
       top and everything below it moves up into the space */
    this.revealRowBox = null;
    const q = this.currentQuestion();
    const f = q.flower;
    const correct = this.lastAnswer && this.lastAnswer.pickedId === f.id;

    const banner = new PIXI.Graphics();
    banner.beginFill(correct ? GOOD : BAD);
    roundRect(banner, 24, 14, 988, 62, 14);
    banner.endFill();
    layer.addChild(banner);
    const bannerText = correct
      ? this.verdict + '! +' + (this.lastAnswer ? this.lastAnswer.gained : 0) + ' points'
      : this.verdict + '!';
    const bt = makeText(bannerText, 32, WHITE);
    bt.position.set(518, 45);
    layer.addChild(bt);
    const rBadge = new PIXI.Graphics();
    rBadge.lineStyle(3, GOLD, 1);
    rBadge.beginFill(PURPLE); roundRect(rBadge, 1146 - 110, 45 - 26, 220, 52, 26); rBadge.endFill();
    layer.addChild(rBadge);
    const rBadgeText = makeText(this.level === 2 ? 'MEDIUM' : 'EASY', 26, WHITE);
    rBadgeText.position.set(1146, 45);
    layer.addChild(rBadgeText);
    this.revealBadgeText = rBadgeText.text;

    /* the name line, wrapped by measured width */
    const nameStr = f.commonName + ' — ' + f.latinName;
    const probe = makeText(nameStr, 27, INK);
    const nameLines = [];
    if (probe.width <= 780) {
      nameLines.push(nameStr);
    } else {
      let cur = '';
      nameStr.split(' ').forEach(function (wd) {
        const cand = cur ? cur + ' ' + wd : wd;
        probe.text = cand;
        if (probe.width <= 780 || !cur) cur = cand;
        else { nameLines.push(cur); cur = wd; }
      });
      if (cur) nameLines.push(cur);
    }
    nameLines.forEach(function (ln, i) {
      const t = makeText(ln, 27, INK);
      t.position.set(858, 100 + i * 36);
      layer.addChild(t);
    });
    this.revealNameLines = nameLines.length;
    const PANEL_Y = nameLines.length > 1 ? 164 : 124;
    const PANEL_H = 608 - PANEL_Y;

    /* photograph (cover) + credit wrapped to the picture
       column; illustration whole (contain) on cream. v1.2.13:
       both pictures are BIGGER (260, up from 200) and the
       column starts right under the verdict banner. */
    const pFrame = new PIXI.Graphics();
    pFrame.lineStyle(3, GOLD, 1); roundRect(pFrame, 101, 96, 266, 266, 12); layer.addChild(pFrame);
    const photo = coverSprite(this.textures['photo-' + f.id] || PIXI.Texture.EMPTY, f.photoW, f.photoH, 260, 260);
    photo.position.set(104, 99);
    layer.addChild(photo);
    this.revealPhotoBox = { x: 104, y: 99, w: 260, h: 260, rw: photo.renderedW, rh: photo.renderedH,
      sx: photo.srcX, sy: photo.srcY, sw: photo.srcW, sh: photo.srcH, tw: photo.srcFullW, th: photo.srcFullH };
    const cap1 = makeText('Photo: ' + f.photoCredit + ', ' + f.photoLicense + ',', 14, DIM, { font: FONT_BODY, weight: 'normal' });
    cap1.position.set(234, 377);
    layer.addChild(cap1);
    const cap2 = makeText('Wikimedia Commons', 14, DIM, { font: FONT_BODY, weight: 'normal' });
    cap2.position.set(234, 395);
    layer.addChild(cap2);
    this.revealPhotoCapBox = { x: 234, y: 377 };
    const iFrame = new PIXI.Graphics();
    iFrame.lineStyle(2, BORDER, 1);
    iFrame.beginFill(CREAM); roundRect(iFrame, 101, 412, 266, 266, 12); iFrame.endFill();
    layer.addChild(iFrame);
    const ill = containSprite(this.textures['ill-' + f.id] || PIXI.Texture.EMPTY, f.illW, f.illH, 260, 260);
    /* v1.2.9 fix (Miraenda's on-Jibo test, Dec 21): containSprite
       centres its picture INSIDE its container, so the container
       goes at the frame's TOP-LEFT (104, 415) — v1.2.6–1.2.8 put
       it at the frame's centre, which pushed the illustration
       out of its frame and off the bottom of the screen. */
    ill.position.set(104, 415);
    layer.addChild(ill);
    this.revealIllBox = { x: 104, y: 415, w: 260, h: 260, rw: ill.renderedW, rh: ill.renderedH, cx: 234, cy: 545,
      px: ill.position.x, py: ill.position.y };
    const iCap = makeText('Botanical illustration · ' + f.family, 13, DIM, { font: FONT_BODY, weight: 'normal' });
    iCap.position.set(234, 693);
    layer.addChild(iCap);
    this.revealIllCapBox = { x: 234, y: 693, bottom: 700 };

    /* the flower's story */
    layer.addChild(this.panel(460, PANEL_Y, 796, PANEL_H, CREAM, 0));
    this.revealPanelBox = { x: 460, y: PANEL_Y, w: 796, h: PANEL_H };
    const sections = [
      { label: 'Gardening:', body: f.practical },
      { label: 'History:', body: f.history },
      { label: 'Fun fact:', body: f.funFact }
    ];
    const contentFor = function (fs) {
      const lh = fs + 9;
      let total = 18;
      sections.forEach(function (s) {
        total += wrapTextLines(s.label + ' ' + s.body, fs, 748).length * lh + 12;
      });
      return total - 12;
    };
    /* Miraenda, Dec 21: the story size is FIXED (the old
       shrink-to-fit is gone — too small on Jibo's screen; a
       story that does not fit scrolls instead). 20px first,
       then 21 once the flower strip came off the top and the
       panel grew taller (v1.2.13, her call from the mocks).
       The section labels run INLINE at the start of each
       section (they are already purple, so they do not need
       a line of their own), with a little more space between
       the sections. */
    const fontSize = 22;
    this.revealFontSize = fontSize;
    const contentH = contentFor(fontSize);
    const scrolls = contentH + 34 > PANEL_H;
    this.revealScrolls = scrolls;
    this.revealMaxOffset = scrolls ? contentH - PANEL_H + 30 : 0;
    this.revealTextBottom = scrolls ? 608 : PANEL_Y + contentH;

    const storyParent = scrolls ? new PIXI.Container() : layer;
    if (scrolls) {
      storyParent.position.set(0, 0);
      layer.addChild(storyParent);
      const maskG = new PIXI.Graphics();
      maskG.beginFill(0xFFFFFF); maskG.drawRect(460, PANEL_Y + 2, 796, PANEL_H - 32); maskG.endFill();
      layer.addChild(maskG);
      storyParent.mask = maskG;
    }
    let y = PANEL_Y + 18;
    sections.forEach(function (s, si) {
      const lines = wrapTextLines(s.label + ' ' + s.body, fontSize, 748);
      lines.forEach(function (line, li) {
        if (li === 0) {
          const lab = makeText(s.label, fontSize, PURPLE);
          lab.anchor.set(0, 0); lab.position.set(484, y);
          storyParent.addChild(lab);
          const rest = line.slice(s.label.length).replace(/^\s+/, '');
          if (rest) {
            const rt = makeText(rest, fontSize, INK, { font: FONT_BODY, weight: 'normal', align: 'left' });
            rt.anchor.set(0, 0);
            rt.position.set(484 + lab.width + Math.round(fontSize * 0.30), y);
            storyParent.addChild(rt);
          }
        } else {
          const lt = makeText(line, fontSize, INK, { font: FONT_BODY, weight: 'normal', align: 'left' });
          lt.anchor.set(0, 0); lt.position.set(484, y);
          storyParent.addChild(lt);
        }
        y += fontSize + 9;
      });
      if (si < sections.length - 1) y += 12;
    });
    /* the database line stays pinned at the panel's bottom,
       outside the scrolling story */
    const db = makeText('See ' + f.commonName + ' in the ' + f.databaseName + ' flower database', 16, DIM,
      { font: FONT_BODY, weight: 'normal', fstyle: 'italic' });
    db.anchor.set(0, 0.5); db.position.set(484, PANEL_Y + PANEL_H - 20);
    layer.addChild(db);

    if (scrolls) {
      let offset = 0;
      this.revealOffset = 0;
      const thumb = new PIXI.Graphics();
      layer.addChild(thumb);
      const arrow = new PIXI.Graphics();
      layer.addChild(arrow);
      const drawCues = function () {
        thumb.clear();
        thumb.beginFill(0xE6DABE); roundRect(thumb, 1240, PANEL_Y + 12, 6, PANEL_H - 24, 3); thumb.endFill();
        const trackH = PANEL_H - 24;
        const thumbH = Math.max(24, trackH * (PANEL_H - 48) / contentH);
        const ty = PANEL_Y + 12 + (self.revealMaxOffset > 0 ? (trackH - thumbH) * (offset / self.revealMaxOffset) : 0);
        thumb.beginFill(PURPLE); roundRect(thumb, 1240, ty, 6, thumbH, 3); thumb.endFill();
        arrow.clear();
        if (offset < self.revealMaxOffset - 1) {
          const by = PANEL_Y + PANEL_H - 34;
          arrow.beginFill(PURPLE);
          arrow.drawPolygon([858 - 11, by, 858 + 11, by, 858, by + 12]);
          arrow.endFill();
        }
      };
      drawCues();
      this.revealThumb = thumb;
      const drag = new PIXI.Graphics();
      drag.beginFill(0xFFFFFF, 0); drag.drawRect(460, PANEL_Y, 796, PANEL_H); drag.endFill();
      drag.interactive = true;
      layer.addChild(drag);
      let dragStartY = null, dragStartOff = 0;
      const evY = function (e) { return e && e.data && e.data.global ? e.data.global.y : 0; };
      drag.on('pointerdown', function (e) { dragStartY = evY(e); dragStartOff = offset; });
      drag.on('pointermove', function (e) {
        if (dragStartY === null) return;
        offset = Math.max(0, Math.min(self.revealMaxOffset, dragStartOff + (dragStartY - evY(e))));
        storyParent.position.set(0, -offset);
        self.revealOffset = offset;
        drawCues();
      });
      drag.on('pointerup', function () { dragStartY = null; });
      drag.on('pointerupoutside', function () { dragStartY = null; });
    }

    const restartBtn = this.makeButton(240, 85, { fill: QUIT_RED, label: 'Restart', labelSize: 30, labelColor: CREAM,
      onTap: function () { self.finishGame(false); } });
    restartBtn.position.set(580, 661);
    layer.addChild(restartBtn);
    const last = this.qIndex + 1 >= this.questions.length;
    this.nextBtn = this.makeButton(540, 85, { fill: PURPLE, label: last ? 'Finish' : 'Next flower', labelSize: 30, labelColor: CREAM,
      onTap: function () { self.nextQuestion(); } });
    this.nextBtn.position.set(986, 661);
    layer.addChild(this.nextBtn);

    /* sound toggles stacked up-and-down in the gap between
       the picture column and the panel, centred between the
       two images (TOGGLE_SPOTS + TOGGLE_VERTICAL) */
    this.makeSoundToggles(layer, 'reveal');

    this.showLayer('reveal');
    /* read the verdict, the points and the flower's facts aloud
       (guarded — silent if the runtime has no speech hook, and
       silent when this player has muted the speaker toggle) */
    if (this.verdictSpeech) this.speak(this.verdictSpeech);
  }

  /* ---------- end screen ---------- */
  /* v1.2.6 (end mocks rev 6 + rev 8, approved): short flower
     row; heading "Well played, <name>!" for a finished game
     (the shipped "Game over" stays for a run stopped early);
     level badge; "N of 10 right"; "Score N"; "New best!"
     directly under the score when this game beat the player's
     best; then the "Progress" block (label exactly "Progress",
     "N of 65 flowers met" / "Best score N") above THREE buttons
     — Play again, Home, Quit — each 300x84 with the same 3px
     gold outline: Play again purple with a cream label, Home
     GOLD-filled with a WHITE label (back to the start page),
     Quit deep red with a cream label (truly exits). One-line
     heading positions are rev 6 EXACTLY (badge cy 278, buttons
     cy 612); a heading too wide for one line wraps to two
     ("Well played," / "<name>!") and the block below is pulled
     up with the +34 shift only (rev 8). */
  showEnd() {
    const self = this;
    const layer = this.endLayer;
    clearLayer(layer);
    this.endRowBox = this.addFlowerRow(layer, 'short');
    const needsName = !this.resultSaved && this.answered >= 1;
    const name = (this.playerName || '').trim();

    const heading = this.quitEarly ? 'Game over' : (name ? 'Well played, ' + name + '!' : 'Well played!');
    const probe = makeText(heading, 56, PURPLE);
    const twoLine = !this.quitEarly && !!name && probe.width > 1180;
    const shift = twoLine ? 34 : 0;
    if (twoLine) {
      const h1 = makeText('Well played,', 56, PURPLE);
      h1.position.set(640, 188);
      layer.addChild(h1);
      const h2 = makeText(name + '!', 56, PURPLE);
      h2.position.set(640, 246);
      layer.addChild(h2);
    } else {
      const title = makeText(heading, 56, PURPLE);
      title.position.set(640, 212);
      layer.addChild(title);
    }
    this.endHeadingText = heading;
    this.endTwoLine = twoLine;

    const badge = new PIXI.Graphics();
    badge.lineStyle(3, GOLD, 1);
    badge.beginFill(PURPLE); roundRect(badge, 640 - 110, 278 + shift - 26, 220, 52, 26); badge.endFill();
    layer.addChild(badge);
    const badgeText = makeText(this.level === 2 ? 'MEDIUM' : 'EASY', 26, WHITE);
    badgeText.position.set(640, 278 + shift);
    layer.addChild(badgeText);
    this.endBadgeText = badgeText.text;

    const denom = this.quitEarly ? (this.answered > 0 ? this.answered : this.questions.length) : this.questions.length;
    const right = makeText(this.correctCount + ' of ' + denom + ' right', 32, INK);
    right.position.set(640, 344 + shift);
    layer.addChild(right);
    const fs = makeText('Score ' + this.score, 64, PURPLE);
    fs.position.set(640, 404 + shift);
    layer.addChild(fs);
    if (this.endNewBest) {
      const nb = makeText('New best!', 30, GOLD_DEEP);
      nb.position.set(640, 454 + shift);
      layer.addChild(nb);
    }

    if (needsName) {
      /* the shipped save-your-score panel, in the Progress
         block's place (the mocks do not cover this state) */
      layer.addChild(this.panel(240, 462 + shift, 800, 104, CREAM, 0));
      const lab = makeText(this.nameError || 'Add your name to the scoreboard', 20, this.nameError ? BAD : INK,
        { font: FONT_BODY, weight: 'normal' });
      lab.anchor.set(0, 0.5); lab.position.set(272, 486 + shift);
      layer.addChild(lab);
      const field = this.makeButton(470, 54, { fill: PAPER, border: BORDER, radius: 10,
        label: this.playerName || 'Tap to type your name', labelSize: 21,
        labelColor: this.playerName ? INK : DIM, font: FONT_BODY,
        onTap: function () { self.openKeyboard('end'); } });
      field.position.set(272 + 235, 528 + shift);
      layer.addChild(field);
      this.saveScoreBtn = this.makeButton(240, 54, { fill: GOLD, label: 'Save score', labelSize: 21, labelColor: PURPLE_DEEP,
        onTap: function () {
          if (!((self.playerName || '').trim())) {
            self.nameError = 'Add a name first — that\u2019s whose score goes on the board.';
            self.showEnd();
            return;
          }
          self.nameError = '';
          self.recordResult();
          self.endNewBest = self.score > self.endPrevBest;
          self.showEnd();
        } });
      this.saveScoreBtn.position.set(776 + 120, 528 + shift);
      layer.addChild(this.saveScoreBtn);
    } else {
      const prog = name ? this.playerProgress(name) : null;
      const seen = prog ? (prog.seen || []).length : 0;
      const best = prog ? (prog.bestScore || 0) : 0;
      const pl = makeText('Progress', 24, INK);
      pl.position.set(640, 492 + shift);
      layer.addChild(pl);
      const m1 = makeText(seen + ' of ' + FLOWERS.length + ' flowers met', 23, INK, { font: FONT_BODY, weight: 'normal' });
      m1.position.set(640, 518 + shift);
      layer.addChild(m1);
      const m2 = makeText('Best score ' + best, 23, INK, { font: FONT_BODY, weight: 'normal' });
      m2.position.set(640, 544 + shift);
      layer.addChild(m2);
    }

    const btnCy = 612 + shift;
    const again = this.makeButton(300, 84, { fill: PURPLE, border: GOLD, borderW: 3, label: 'Play again', labelSize: 30, labelColor: CREAM,
      onTap: function () { self.startGame(); } });
    again.position.set(273, btnCy);
    layer.addChild(again);
    const home = this.makeButton(300, 84, { fill: GOLD, border: GOLD, borderW: 3, label: 'Home', labelSize: 30, labelColor: WHITE,
      onTap: function () { self.showHome(); } });
    home.position.set(640, btnCy);
    layer.addChild(home);
    const quit = this.makeButton(300, 84, { fill: QUIT_RED, border: GOLD, borderW: 3, label: 'Quit', labelSize: 30, labelColor: CREAM,
      onTap: function () { self.quitSkill(); } });
    quit.position.set(1007, btnCy);
    layer.addChild(quit);
    this.endBtnCy = btnCy;

    /* sound toggles at the far right of the Score line, right
       edge on Quit's edge; they follow the Score line down when
       the heading wraps (the +34 shift) */
    this.makeSoundToggles(layer, 'end');
    if (shift) {
      this.voiceToggleBtn.position.y += shift;
      this.musicToggleBtn.position.y += shift;
      this.togglePairBox.y += shift;
    }

    this.showLayer('end');
    /* read the final result aloud, once per finished game
       (guarded, and silent when this player has muted it) */
    if (this.endSpeakPending) {
      this.endSpeakPending = false;
      this.speak((this.quitEarly ? 'Game over. ' : (name ? 'Well played, ' + name + '! ' : 'Well played! ')) +
        this.correctCount + ' of ' + denom + ' right. Score ' + this.score + '.' +
        (this.endNewBest ? ' New best!' : ''));
    }
  }

  /* ---------- on-screen keyboard (skill-drawn; BEam's shared keyboard
       has no published skill API) ---------- */
  openKeyboard(ret) {
    this.kbReturn = ret;
    this.kbText = this.playerName || '';
    this.kbShift = true; /* names start capitalised */
    this.buildKeyboard();
    this.showLayer('kb');
  }

  buildKeyboard() {
    const self = this;
    const layer = this.kbLayer;
    clearLayer(layer);
    this.kbKeys = [];

    const shade = new PIXI.Graphics();
    shade.beginFill(PURPLE_DEEP); shade.drawRect(0, 0, W, H); shade.endFill();
    shade.beginFill(PURPLE, 0.5); shade.drawCircle(110, 30, 300); shade.endFill();
    layer.addChild(shade);

    const prompt = makeText('Your name for the scoreboard', 36, LILAC);
    prompt.position.set(640, 52);
    layer.addChild(prompt);

    const dispBox = new PIXI.Graphics();
    dispBox.lineStyle(2, GOLD, 1); dispBox.beginFill(CREAM);
    roundRect(dispBox, 90, 84, 1100, 74, 14); dispBox.endFill();
    layer.addChild(dispBox);
    this.kbDisplay = makeText('', 36, INK);
    this.kbDisplay.position.set(640, 121);
    layer.addChild(this.kbDisplay);

    const key = function (cx, cy, w, label, fn, opts) {
      opts = opts || {};
      /* Recorded so the smoke test can prove no two keys touch. */
      self.kbKeys.push({ label: label, cx: cx, cy: cy, w: w, h: 80 });
      const c = new PIXI.Container();
      c.position.set(cx, cy);
      const g = new PIXI.Graphics();
      if (opts.edge) g.lineStyle(2, opts.edge, 1);
      g.beginFill(opts.fill === undefined ? PURPLE : opts.fill);
      roundRect(g, -w / 2, -40, w, 80, 14); g.endFill();
      c.addChild(g);
      const t = makeText(label, opts.size || 36, opts.color === undefined ? CREAM : opts.color);
      c.addChild(t);
      c.interactive = true; c.buttonMode = true;
      c.hitArea = new PIXI.Rectangle(-w / 2, -40, w, 80);
      c.on('pointerdown', function () { c.scale.set(0.94, 0.94); });
      c.on('pointerup', function () { c.scale.set(1, 1); });
      c.on('pointerupoutside', function () { c.scale.set(1, 1); });
      c.on('pointertap', function () { fn(); });
      layer.addChild(c);
      return c;
    };

    const charKey = function (cx, cy, w, ch) {
      const label = (self.kbShift && /[a-z]/.test(ch)) ? ch.toUpperCase() : ch;
      key(cx, cy, w, label, function () { self.kbType(ch); });
    };

    const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    const rowY = [216, 308, 400];
    rows.forEach(function (rowStr, r) {
      const chars = rowStr.split('');
      if (r === 2) {
        key(150, rowY[2], 150, self.kbShift ? 'SHIFT' : 'Shift', function () { self.kbToggleShift(); },
          { fill: self.kbShift ? GOLD : PURPLE_MID, color: self.kbShift ? INK : CREAM, size: 28 });
        chars.forEach(function (ch, i) { charKey(287 + i * 114, rowY[2], 104, ch); });
        key(1119, rowY[2], 172, 'Del', function () { self.kbBack(); }, { fill: PURPLE_MID, size: 28 });
      } else {
        const totalW = chars.length * 104 + (chars.length - 1) * 10;
        const x0 = (W - totalW) / 2;
        chars.forEach(function (ch, i) { charKey(x0 + 52 + i * 114, rowY[r], 104, ch); });
      }
    });

    /* bottom row */
    key(145, 492, 140, '\u2019', function () { self.kbType('\u2019'); }, { size: 32 });
    key(267, 492, 84, '-', function () { self.kbType('-'); });
    key(534, 492, 430, '', function () { self.kbType(' '); });
    key(864, 492, 210, 'Done', function () { self.kbDone(); }, { fill: GOLD, color: INK, size: 30 });
    key(1092, 492, 226, 'Cancel', function () { self.kbCancel(); }, { fill: WHITE, color: PURPLE_DEEP, size: 30 });

    const hint = makeText('Done keeps what you typed · Cancel leaves it as it was', 22, LILAC_DIM,
      { font: FONT_BODY, weight: 'normal' });
    hint.position.set(640, 566);
    layer.addChild(hint);

    this.refreshKbDisplay();
  }

  refreshKbDisplay() {
    if (!this.kbDisplay) return;
    let t = this.kbText;
    if (t.length > 30) t = '…' + t.slice(t.length - 29);
    this.kbDisplay.text = t + '|';
  }

  kbType(ch) {
    let c = ch;
    if (this.kbShift && /[a-z]/.test(c)) c = c.toUpperCase();
    if (this.kbText.length >= 24) return;
    this.kbText += c;
    if (this.kbShift && /[a-z]/.test(ch)) { this.kbShift = false; this.buildKeyboard(); return; }
    this.refreshKbDisplay();
  }
  kbBack() {
    this.kbText = this.kbText.slice(0, -1);
    this.refreshKbDisplay();
  }
  kbToggleShift() {
    this.kbShift = !this.kbShift;
    this.buildKeyboard();
  }
  kbDone() {
    this.playerName = this.kbText.trim();
    /* Remember the name the moment it is confirmed, so it is filled
       in ready next time — even if no game gets played or finished.
       (Before v1.0.1 the name was only kept once a result was
       recorded, so it had to be typed again.) */
    this.store.lastPlayer = this.playerName;
    /* v1.2.6: the sound settings chosen so far belong to this
       name from now on. */
    if (this.playerName) {
      if (!this.store.settings) this.store.settings = {};
      this.store.settings[this.playerName] = { voice: this.voiceOn, music: this.musicOn };
    }
    this.saveStore();
    this.kbReturnTo();
  }
  kbCancel() {
    this.kbReturnTo();
  }
  kbReturnTo() {
    if (this.kbReturn === 'end') this.showEnd();
    else this.showHome(true); /* the keyboard sat over home: no entrance replay */
  }
}

module.exports = PetalPower;
