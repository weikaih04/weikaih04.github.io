const assert = require("node:assert/strict");
const { readFileSync, mkdtempSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { test } = require("node:test");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "../assets/js/publications.js"), "utf8");
const publications = JSON.parse(readFileSync(join(__dirname, "../publications.json"), "utf8")).publications;
const root = join(__dirname, "..");
const BASELINE = "670367e04ee63e5fcd8903c83ebbe41f16dd6ec3";
const manifest = JSON.parse(readFileSync(join(root, "img/research/manifest.json"), "utf8"));
const baselineFile = path => execFileSync("git", ["show", `${BASELINE}:${path}`], { cwd: root, maxBuffer: 100_000_000 });

function element() {
  return {
    hidden: false, dataset: {}, listeners: {}, attributes: {}, innerHTML: "",
    addEventListener(type, fn) {
      const previous = this.listeners[type];
      this.listeners[type] = event => { previous?.(event); fn(event); };
    },
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelectorAll() { return []; }
  };
}

function setup({ reduced = false, intersectionObserver = true } = {}) {
  const observers = [];
  const motion = { ...element(), matches: reduced };
  const themes = element();
  const list = element();
  const videos = Object.entries(manifest.themes).map(([key, media]) => {
    const fallback = { ...element(), hidden: true };
    let end = 0;
    const posterPaper = media.segments.find(segment => (end += segment.length) > media.poster_seconds).paper_id;
    const caption = { ...element(), textContent: ({ blip3d: "BLIP-3D", wilddet3d: "WildDet3D", reflex: "Reflex", molmo3: "Molmo3", molmo2: "Molmo2" })[posterPaper],
      dataset: { jump: posterPaper }, attributes: { href: `#pub-${posterPaper}` } };
    const theme = { querySelector: selector => ({
      ".theme-fallback": fallback, ".theme-caption": caption
    })[selector] };
    return {
      ...element(), dataset: { theme: key }, currentTime: 0, readyState: 0, paused: true, playCalls: 0, fallback, caption,
      closest() { return theme; },
      play() {
        this.playCalls++;
        if (this.rejectPlay) return Promise.reject(new Error("Autoplay blocked"));
        this.paused = false;
        this.listeners.play?.();
        return Promise.resolve();
      },
      pause() { this.paused = true; this.listeners.pause?.(); }
    };
  });
  themes.querySelectorAll = () => videos;
  const lightbox = { ...element(), showModal() { this.open = true; } };
  const expandedVideo = {
    ...element(), playCalls: 0,
    play() { this.playCalls++; return Promise.resolve(); },
    pause() { this.paused = true; },
    removeAttribute(name) { delete this[name]; },
    load() { this.loaded = true; }
  };
  const nodes = { themes, pubList: list, lightbox, lbVideo: expandedVideo, lbClose: element() };
  const context = {
    console, location: { hash: "" },
    document: { getElementById: id => nodes[id] || null, querySelectorAll: () => [] },
    matchMedia: () => motion,
    fetch: () => new Promise(() => {}),
    addEventListener() {}
  };
  if (intersectionObserver) context.IntersectionObserver = class {
    constructor(callback, options) { this.callback = callback; this.options = options; this.targets = []; observers.push(this); }
    observe(target) { this.targets.push(target); }
    disconnect() { this.disconnected = true; }
    enter(target, ratio = 1) { this.callback([{ target, isIntersecting: ratio > 0, intersectionRatio: ratio }]); }
  };
  context.window = context;
  vm.createContext(context);
  // Expose the closure only in this VM; the production script keeps its existing API.
  vm.runInContext(source.replace(/\}\)\(\);\s*$/, `globalThis.api = {
    renderThemes, render, setPubs: value => { PUBS = value; }, setMontages: value => { MONTAGES = value; }
  }; })();`), context);
  context.api.setPubs(publications);
  context.api.setMontages(manifest.themes);
  context.api.renderThemes();
  return { ...context.api, themes, list, videos, observers, motion, nodes };
}

test("theme-owned montages and posters describe directions and retain project tags", () => {
  const { themes, videos } = setup();
  for (const [theme, name] of [
    ["3d", "3D perception &amp; generation in the wild"],
    ["robotics", "Vision-centric robot policies"],
    ["multimodal", "Agentic VLMs for the physical world"]
  ]) {
    assert.ok(themes.innerHTML.includes(`id="theme-video-${theme}" src="img/research/${theme}.mp4" muted loop playsinline preload="auto" tabindex="0" role="button" aria-label="Play ${name} overview video; press Space or Enter to toggle playback" poster="img/research/${theme}.jpg" data-theme="${theme}"`));
    assert.ok(themes.innerHTML.includes(`data-theme-filter="${theme}">${name}</button>`));
  }
  assert.doesNotMatch(themes.innerHTML, /src="img\/papers\//);
  assert.doesNotMatch(themes.innerHTML, /theme-controls|theme-body|data-theme-play|data-video=|<p(?! class="theme-fallback")/);
  assert.match(themes.innerHTML, /data-jump="molmo3">Molmo3<\/a>/);
  assert.match(themes.innerHTML, /data-jump="blip3d">BLIP-3D<\/a>/);
  assert.match(themes.innerHTML, /data-jump="wilddet3d">WildDet3D<\/a>/);
  for (const video of videos) {
    assert.equal(video.playbackRate, 1);
    assert.equal(video.defaultPlaybackRate, 1);
    assert.equal(video.muted, true);
  }
});

test("theme media does not depend on an individual publication's video metadata", () => {
  const { setPubs, renderThemes, themes } = setup();
  setPubs(publications.map(({ local_video, image, ...paper }) => paper));
  renderThemes();
  assert.equal((themes.innerHTML.match(/<video /g) || []).length, 3);
  assert.match(themes.innerHTML, /poster="img\/research\/robotics.jpg"/);
  assert.match(themes.innerHTML, /data-theme-filter="robotics">View Robotics publications/);
});

test("approved theme tags retain their order while Robotics and classifications stay unchanged", () => {
  const { themes } = setup();
  const cards = themes.innerHTML.split('<div class="theme">').slice(1);
  const tags = card => [...card.matchAll(/class="tag" href="#pub-([^"]+)" data-jump="[^"]+">([^<]+)<\/a>/g)].map(match => [match[1], match[2]]);
  assert.deepEqual(tags(cards[0]), [["wildtrack3d", "WildTrack3D"], ["blip3d", "BLIP-3D"], ["wilddet3d", "WildDet3D"]]);
  assert.deepEqual(tags(cards[1]), [["reflex", "Reflex"], ["gam", "GAM"], ["molmoact2", "MolmoAct2"]]);
  assert.deepEqual(tags(cards[2]), [["molmo3", "Molmo3"], ["molmo2", "Molmo2"], ["ipt", "IPT"]]);
  assert.match(cards[1], /data-jump="gam">GAM<\/a>/);
  const gam = publications.find(paper => paper.id === "gam");
  assert.ok(gam.themes.includes("3d"));
  assert.ok(gam.themes.includes("robotics"));
});

test("the reproducible build and generated manifest retain the exact approved EDL", () => {
  const generated = JSON.parse(execFileSync("python3", [join(root, "scripts/build_research_montages.py"), "--manifest"], { encoding: "utf8" }));
  const { source_sha256, ...settings } = manifest;
  assert.deepEqual(settings, generated);
  assert.deepEqual([manifest.width, manifest.height, manifest.fps, manifest.playback_rate], [768, 432, 24, 1]);
  assert.equal(manifest.fit, "contain");
  assert.equal(manifest.overlays, false);
  assert.equal(manifest.content_height, undefined);
  assert.equal(manifest.footer_height, undefined);
  const builder = readFileSync(join(root, "scripts/build_research_montages.py"), "utf8");
  assert.doesNotMatch(builder, /Pillow|FONT_CANDIDATES|LABEL_RENDERER|--font|--label-python|drawtext|overlay=|crop=/);
  assert.equal(manifest.audio, false);
  assert.equal(manifest.transition, "hard cut");
  const approved = {
    "3d": [["blip3d", 18, 6], ["blip3d", 40, 6], ["wilddet3d", 28, 4], ["wilddet3d", 44, 4]],
    robotics: [["reflex", 0, 4], ["gam", 19, 4], ["molmoact2", 35, 4]],
    multimodal: [["molmo3", 48, 6], ["ipt", 11, 4], ["molmo2", 46, 4], ["molmo2", 51, 7]]
  };
  assert.deepEqual(Object.values(manifest.themes).map(entry => entry.poster_seconds), [1.5, 1.5, 2.5]);
  assert.deepEqual(Object.keys(source_sha256).sort(), [...new Set(Object.values(approved).flat().map(([paper]) => `img/papers/${paper}.mp4`))].sort());
  const baselineHashes = JSON.parse(baselineFile("img/research/manifest.json")).source_sha256;
  for (const [path, hash] of Object.entries(baselineHashes)) assert.equal(source_sha256[path], hash, path);
  for (const [theme, edits] of Object.entries(approved)) {
    const entry = manifest.themes[theme];
    assert.deepEqual(entry.segments, edits.map(([paper, start, length]) => ({ paper_id: paper, source: `img/papers/${paper}.mp4`, start, length })));
    assert.equal(entry.duration, edits.reduce((total, [, , length]) => total + length, 0));
    assert.ok(entry.poster_seconds > 0 && entry.poster_seconds < entry.duration);
    for (const segment of entry.segments) {
      assert.equal(createHash("sha256").update(readFileSync(join(root, segment.source))).digest("hex"), source_sha256[segment.source]);
    }
  }
});

test("generated media matches EDL duration and frame count with H264, no audio, faststart, and full-size posters", () => {
  for (const entry of Object.values(manifest.themes)) {
    const video = readFileSync(join(root, entry.video));
    const poster = readFileSync(join(root, entry.poster));
    const probe = path => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", join(root, path)], { encoding: "utf8" }));
    const info = probe(entry.video);
    assert.equal(info.streams.length, 1);
    const stream = info.streams[0];
    assert.deepEqual([stream.codec_type, stream.codec_name, stream.pix_fmt, stream.width, stream.height, stream.r_frame_rate, stream.nb_frames], ["video", "h264", "yuv420p", 768, 432, "24/1", String(entry.duration * manifest.fps)]);
    assert.equal(Number(info.format.duration), entry.segments.reduce((total, segment) => total + segment.length, 0));
    let moov = -1, mdat = -1;
    for (let offset = 0; offset < video.length;) {
      const size = video.readUInt32BE(offset);
      const type = video.toString("ascii", offset + 4, offset + 8);
      if (type === "moov") moov = offset;
      if (type === "mdat") mdat = offset;
      assert.ok(size >= 8 && offset + size <= video.length);
      offset += size;
    }
    assert.ok(moov >= 0 && mdat > moov, "faststart places metadata before video data");
    assert.ok(video.length < 3_000_000, "keep each montage modest");
    assert.equal(poster.readUInt16BE(0), 0xffd8);
    const still = probe(entry.poster).streams[0];
    assert.deepEqual([still.codec_name, still.width, still.height], ["mjpeg", 768, 432]);
  }
});

test("posters are extracted at the exact manifest times from the encoded full-frame montages", () => {
  for (const entry of Object.values(manifest.themes)) {
    const expected = execFileSync("ffmpeg", ["-v", "error", "-ss", String(entry.poster_seconds),
      "-i", join(root, entry.video), "-frames:v", "1", "-q:v", "2", "-f", "image2pipe", "-"]);
    assert.deepEqual(readFileSync(join(root, entry.poster)), expected, entry.poster);
  }
});

test("builder --themes selectively encodes and publishes while defaults and the full manifest are retained under TMPDIR", () => {
  const scratch = mkdtempSync(join(tmpdir(), "research-builder-test-"));
  try {
    // Stub only external media work; exercise the actual CLI, temp paths and publishing.
    execFileSync("python3", ["-c", `
import contextlib, importlib.util, io, json, os, subprocess, sys, tempfile
from pathlib import Path
from unittest.mock import patch
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("builder", sys.argv[1])
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
with tempfile.TemporaryDirectory(prefix="fixture-") as fixture:
    b.ROOT = Path(fixture)
    output = b.ROOT / "img/research"
    output.mkdir(parents=True)
    for paper in {paper for edits in b.EDL.values() for paper, _, _ in edits}:
        path = b.ROOT / f"img/papers/{paper}.mp4"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(paper.encode())
    for ext in ("mp4", "jpg"):
        (output / f"robotics.{ext}").write_bytes(b"preserve robotics")
    encoded = []
    def fake_run(*args):
        if "-filters" in args:
            filters = "scale pad fps setpts setsar format".split()
            return subprocess.CompletedProcess(args, 0, "".join(f" ... {f} V->V filter\\n" for f in filters).encode())
        target = Path(args[-1])
        assert target.resolve().is_relative_to(Path(os.environ["TMPDIR"]).resolve())
        target.write_bytes(b"encoded")
        encoded.append(target)
        return subprocess.CompletedProcess(args, 0, b"")
    with patch.object(b, "run", fake_run), patch.object(b, "probe", return_value={"streams": [{"codec_type": "video", "duration": "200"}]}), patch.object(b, "verify"), patch.object(b.shutil, "which", return_value="installed"), contextlib.redirect_stdout(io.StringIO()):
        with patch.object(sys, "argv", ["builder", "--themes", "3d", "multimodal"]):
            b.main()
        assert {path.name for path in output.iterdir()} == {"3d.mp4", "3d.jpg", "multimodal.mp4", "multimodal.jpg", "robotics.mp4", "robotics.jpg", "manifest.json"}
        assert not any(path.name.startswith("robotics") for path in encoded)
        for ext in ("mp4", "jpg"):
            assert (output / f"robotics.{ext}").read_bytes() == b"preserve robotics"
        data = json.loads((output / "manifest.json").read_text())
        hashes = data.pop("source_sha256")
        assert data == b.manifest()
        assert set(hashes) == {f"img/papers/{paper}.mp4" for edits in b.EDL.values() for paper, _, _ in edits}
        assert all(not path.exists() for path in encoded), "temporary encodes must be cleaned up"
        encoded.clear()
        with patch.object(sys, "argv", ["builder"]):
            b.main()
        assert {path.stem for path in encoded if path.name in ("3d.mp4", "robotics.mp4", "multimodal.mp4")} == set(b.EDL)
` , join(root, "scripts/build_research_montages.py")], { env: { ...process.env, TMPDIR: scratch } });
    const selected = JSON.parse(execFileSync("python3", [join(root, "scripts/build_research_montages.py"), "--themes", "3d", "multimodal", "--manifest"], { encoding: "utf8" }));
    const { source_sha256, ...settings } = manifest;
    assert.deepEqual(selected, settings);
    assert.throws(() => execFileSync("python3", [join(root, "scripts/build_research_montages.py"), "--themes", "invalid"], { stdio: "pipe" }), /invalid choice/);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("every variable-length segment contains demo motion across the full frame", () => {
  const frameSize = 128 * 72;
  for (const [theme, entry] of Object.entries(manifest.themes)) {
    const frames = execFileSync("ffmpeg", ["-v", "error", "-i", join(root, entry.video),
      "-vf", "fps=4,scale=128:72,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1_000_000 });
    assert.equal(frames.length, entry.duration * 4 * frameSize);
    let offset = 0;
    entry.segments.forEach(segment => {
      let difference = 0;
      // Compare within each edit, so a hard cut cannot pass this check.
      for (let frame = offset * 4 + 1; frame < (offset + segment.length) * 4; frame++) {
        for (let pixel = 0; pixel < frameSize; pixel++) {
          difference += Math.abs(frames[frame * frameSize + pixel] - frames[(frame - 1) * frameSize + pixel]);
        }
      }
      assert.ok(difference / ((segment.length * 4 - 1) * frameSize) > 0.5, `${theme}: ${segment.source} must contain motion`);
      offset += segment.length;
    });
  }
});

test("encoded frames preserve complete sources at 1x with no added footer or overlays", () => {
  const width = 192, height = 108, frameSize = width * height;
  // Sample early, middle and late frames of every edit against the original.
  // Checking each row also catches a bottom strip that a global average could hide.
  function frames(path, start, length, original) {
    const fit = original
      ? "scale=768:432:force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1:flags=lanczos,pad=768:432:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=yuv420p,"
      : "";
    // Seek each output frame directly: concatenated clips can change color metadata,
    // which reinitializes ffmpeg filters and resets their frame counters.
    return Buffer.concat([0.5, length / 2, length - 0.5].map(second => execFileSync("ffmpeg", [
      "-v", "error", "-ss", String(original ? start : start + second), "-i", join(root, path),
      "-vf", `setpts=PTS-STARTPTS,fps=24,${fit}scale=192:108,format=gray`,
      ...(original ? ["-ss", String(second)] : []),
      "-frames:v", "1", "-f", "rawvideo", "-"
    ], { maxBuffer: 1_000_000 })));
  }
  for (const [theme, entry] of Object.entries(manifest.themes)) {
    let offset = 0;
    entry.segments.forEach((segment, index) => {
      const expected = frames(segment.source, segment.start, segment.length, true);
      const actual = frames(entry.video, offset, segment.length, false);
      offset += segment.length;
      assert.equal(actual.length, 3 * frameSize);
      assert.equal(expected.length, actual.length);
      let total = 0;
      for (let row = 0; row < height * 3; row++) {
        let difference = 0;
        for (let x = 0; x < width; x++) {
          const pixel = row * width + x;
          difference += Math.abs(actual[pixel] - expected[pixel]);
        }
        assert.ok(difference / width < 8, `${theme} edit ${index}, row ${row % height}: source frame must remain intact`);
        total += difference;
      }
      assert.ok(total / actual.length < 4, `${theme} edit ${index}: source timing and full-frame composition must match`);
    });
  }
});

test("publication video buttons still open the existing lightbox", () => {
  const { list, nodes } = setup();
  list.listeners.click({ target: { closest: selector => selector === "[data-video]"
    ? { dataset: { video: "img/papers/molmo2.mp4" } } : null } });
  assert.equal(nodes.lightbox.open, true);
  assert.equal(nodes.lbVideo.src, "img/papers/molmo2.mp4");
  assert.equal(nodes.lbVideo.playCalls, 1);
});

test("viewport playback and accessible manual pause survive publication rerenders", () => {
  const { videos, observers, render } = setup();
  const video = videos[0];
  const themeObserver = observers[0];
  assert.equal(themeObserver.targets.length, 3);
  themeObserver.enter(video, 0.1);
  assert.equal(video.paused, true);
  themeObserver.enter(video);
  assert.equal(video.paused, false);
  assert.equal(video.attributes["aria-label"], "Pause 3D perception & generation in the wild overview video; press Space or Enter to toggle playback");
  video.listeners.click();
  assert.equal(video.paused, true);
  themeObserver.enter(video, 0);
  themeObserver.enter(video);
  assert.equal(video.paused, true, "a manual pause persists when returning to the viewport");
  video.listeners.click();
  assert.equal(video.paused, false);
  render();
  render();
  assert.equal(observers[1].disconnected, true, "publication observer is replaced");
  assert.equal(themeObserver.disconnected, undefined, "theme observer stays connected");
  themeObserver.enter(video, 0);
  assert.equal(video.paused, true);
  assert.match(video.attributes["aria-label"], /^Play /);
  themeObserver.enter(video);
  assert.equal(video.paused, false);
});

test("focused videos toggle with Space and Enter without scrolling or repeated toggles", () => {
  const { videos } = setup({ reduced: true });
  const video = videos[0];
  let prevented = 0;
  const key = (key, repeat = false) => video.listeners.keydown({ key, repeat, preventDefault() { prevented++; } });
  key(" ");
  assert.equal(video.paused, false);
  key(" ", true);
  assert.equal(video.paused, false);
  key("Enter");
  assert.equal(video.paused, true);
  key("Escape");
  assert.equal(prevented, 3);
  assert.equal(video.paused, true);
});

test("reduced motion keeps the initial frame static and permits manual playback", () => {
  const { videos, observers, motion } = setup({ reduced: true });
  const video = videos[0];
  observers[0].enter(video);
  assert.equal(video.playCalls, 0);
  video.listeners.click();
  assert.equal(video.paused, false);
  observers[0].enter(video, 0);
  assert.equal(video.paused, true);
  observers[0].enter(video);
  assert.equal(video.paused, false, "manual playback may resume in view");
  motion.listeners.change();
  assert.equal(video.paused, true, "a motion preference change clears manual playback");
  assert.match(video.attributes["aria-label"], /^Play /);
});

test("manual playback works without IntersectionObserver", () => {
  const { videos } = setup({ intersectionObserver: false });
  assert.equal(videos[0].playCalls, 0);
  videos[0].listeners.click();
  assert.equal(videos[0].paused, false);
});

test("failed playback leaves Play available and a media error exposes the direction fallback", async () => {
  const { videos, observers } = setup();
  const video = videos[0];
  video.rejectPlay = true;
  observers[0].enter(video);
  await Promise.resolve();
  assert.match(video.attributes["aria-label"], /^Play /);
  video.listeners.error();
  assert.equal(video.hidden, true);
  assert.equal(video.fallback.hidden, false);
  assert.equal(video.caption.hidden, true);
});

test("theme title filters and project jumps retain publication behavior", () => {
  const { themes, list, nodes } = setup();
  let scrolled = false;
  nodes.publications = { scrollIntoView() { scrolled = true; } };
  themes.listeners.click({ target: { closest: selector => selector === "[data-theme-filter]" ? { dataset: { themeFilter: "robotics" } } : null } });
  assert.equal(scrolled, true);
  assert.match(list.innerHTML, /id="pub-reflex"/);
  assert.doesNotMatch(list.innerHTML, /id="pub-molmo2"/);
  let jumped = false;
  nodes["pub-molmo2"] = {
    scrollIntoView() { jumped = true; },
    classList: { remove() {}, add() {} }, offsetWidth: 1
  };
  themes.listeners.click({
    preventDefault() {},
    target: { closest: selector => selector === "[data-jump]" ? { dataset: { jump: "molmo2" } } : null }
  });
  assert.equal(jumped, true);
  assert.match(list.innerHTML, /id="pub-molmo2"/);
});

function expectCaption(video, seconds, id, label, event = "timeupdate") {
  video.currentTime = seconds;
  video.listeners[event]();
  assert.equal(video.caption.textContent, label);
  assert.equal(video.caption.dataset.jump, id);
  assert.equal(video.caption.attributes.href, `#pub-${id}`);
}

test("captions start with the paper visible in each poster and sync when the first frame loads", () => {
  const { videos } = setup();
  assert.match(setup().themes.innerHTML, /class="theme-caption" href="#pub-blip3d" data-jump="blip3d">BLIP-3D<\/a>/);
  assert.match(setup().themes.innerHTML, /class="theme-caption" href="#pub-molmo3" data-jump="molmo3">Molmo3<\/a>/);
  assert.deepEqual(videos.map(video => video.caption.textContent), ["BLIP-3D", "Reflex", "Molmo3"]);
  expectCaption(videos[0], 0, "blip3d", "BLIP-3D", "loadeddata");
  expectCaption(videos[2], 0, "molmo3", "Molmo3", "loadeddata");
});

test("3D captions retain BLIP-3D across both edits then switch to WildDet3D at 12s", () => {
  const video = setup().videos[0];
  for (const seconds of [0, 1.5, 5.999, 6, 11.999]) expectCaption(video, seconds, "blip3d", "BLIP-3D");
  for (const seconds of [12, 15.999, 16, 19.999, 20]) expectCaption(video, seconds, "wilddet3d", "WildDet3D");
});

test("robotics captions switch at 4s and 8s and stay on MolmoAct2 through the final frame", () => {
  const video = setup().videos[1];
  for (const [seconds, id, label] of [[0, "reflex", "Reflex"], [3.999, "reflex", "Reflex"],
    [4, "gam", "GAM"], [7.999, "gam", "GAM"], [8, "molmoact2", "MolmoAct2"],
    [11.999, "molmoact2", "MolmoAct2"], [12, "molmoact2", "MolmoAct2"]]) {
    expectCaption(video, seconds, id, label);
  }
});

test("VLM captions show Molmo3 for 0–6s, IPT for 6–10s, then Molmo2 through 21s", () => {
  const video = setup().videos[2];
  for (const seconds of [0, 2.5, 5.999]) expectCaption(video, seconds, "molmo3", "Molmo3");
  for (const seconds of [6, 9.999]) expectCaption(video, seconds, "ipt", "IPT");
  for (const seconds of [10, 13.999, 14, 19, 20.999, 21]) expectCaption(video, seconds, "molmo2", "Molmo2");
});

test("captions update on backward and forward seeks and reset when playback loops", () => {
  const { videos } = setup();
  for (const event of ["seeking", "seeked"]) {
    expectCaption(videos[1], 9, "molmoact2", "MolmoAct2", event);
    expectCaption(videos[1], 5, "gam", "GAM", event);
    expectCaption(videos[1], 1, "reflex", "Reflex", event);
    expectCaption(videos[0], 16, "wilddet3d", "WildDet3D", event);
    expectCaption(videos[0], 6, "blip3d", "BLIP-3D", event);
    expectCaption(videos[0], 12, "wilddet3d", "WildDet3D", event);
    expectCaption(videos[2], 20, "molmo2", "Molmo2", event);
    expectCaption(videos[2], 6, "ipt", "IPT", event);
    expectCaption(videos[2], 2, "molmo3", "Molmo3", event);
    expectCaption(videos[2], 10, "molmo2", "Molmo2", event);
  }
  for (const event of ["timeupdate", "ended", "play"]) {
    expectCaption(videos[2], 20.999, "molmo2", "Molmo2", event);
    expectCaption(videos[2], 0.01, "molmo3", "Molmo3", event);
    expectCaption(videos[0], 19.999, "wilddet3d", "WildDet3D", event);
    expectCaption(videos[0], 0.01, "blip3d", "BLIP-3D", event);
  }
});

test("caption timing comes from manifest segments rather than a second EDL", () => {
  const { setMontages, renderThemes, videos } = setup();
  const changed = JSON.parse(JSON.stringify(manifest.themes));
  changed.robotics.segments[0].length = 2;
  setMontages(changed);
  renderThemes();
  expectCaption(videos[1], 2.5, "gam", "GAM");
  expectCaption(videos[1], 6, "molmoact2", "MolmoAct2");
  for (const entry of Object.values(manifest.themes)) {
    for (const segment of entry.segments) assert.ok(publications.some(paper => paper.id === segment.paper_id));
  }
});

test("caption uses the paper display font and overlays the intact canvas without a footer or panel", () => {
  const css = readFileSync(join(root, "assets/css/style.scss"), "utf8");
  assert.match(css, /--display:\s*"Source Serif 4"/);
  const caption = css.match(/\.theme-caption\s*\{([^}]+)\}/)[1];
  const title = css.match(/\.pub-title\s*\{([^}]+)\}/)[1];
  assert.match(title, /font:\s*600 .*var\(--display\)/);
  assert.match(caption, /font:\s*400 \.75rem\/1\.3 var\(--display\)/);
  assert.match(caption, /position:\s*absolute/);
  assert.match(caption, /bottom:\s*6px; left:\s*8px/);
  assert.match(caption, /color:\s*#fff/);
  assert.match(caption, /text-shadow:\s*0 1px 2px rgba\(0, 0, 0, \.65\)/);
  assert.doesNotMatch(caption, /background|padding|border|height|width/);
  assert.match(css, /\.theme-media video\s*\{[^}]*width: 100%; height: 100%; object-fit: contain/);
});

test("research media clips to the same 8px rounded rectangle as publication media", () => {
  const css = readFileSync(join(root, "assets/css/style.scss"), "utf8");
  for (const selector of ["theme-media", "media"]) {
    const media = css.match(new RegExp(`\\.${selector}\\s*\\{([^}]+)\\}`))[1];
    assert.match(media, /border-radius:\s*8px\s*;/);
    assert.match(media, /overflow:\s*hidden\s*;/);
  }
});

test("all three captions share a 6px bottom offset without theme-specific offsets", () => {
  const css = readFileSync(join(root, "assets/css/style.scss"), "utf8");
  const caption = css.match(/\.theme-caption\s*\{([^}]+)\}/)[1];
  assert.match(caption, /bottom:\s*6px; left:\s*8px/);
  assert.match(caption, /font:\s*400 \.75rem\/1\.3 var\(--display\)/);
  assert.equal((css.match(/\.theme-caption\s*\{/g) || []).length, 1);
  assert.doesNotMatch(css, /\.theme-media:has\(video\[data-theme="3d"\]\) \.theme-caption/);
});

test("publication originals, JSON and robotics media remain byte-identical to the immutable baseline", () => {
  const originals = execFileSync("git", ["ls-tree", "-r", "--name-only", BASELINE, "img/papers"], { cwd: root, encoding: "utf8" }).trim().split("\n").filter(Boolean);
  assert.ok(originals.length > 0);
  for (const path of ["publications.json", ...originals, "img/research/robotics.mp4", "img/research/robotics.jpg"]) {
    const original = baselineFile(path);
    assert.equal(createHash("sha256").update(readFileSync(join(root, path))).digest("hex"),
      createHash("sha256").update(original).digest("hex"), path);
  }
  assert.deepEqual(manifest.themes.robotics, JSON.parse(baselineFile("img/research/manifest.json")).themes.robotics);
});
