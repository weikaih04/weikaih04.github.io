const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const vm = require('node:vm');

const root = join(__dirname, '..');
const publications = JSON.parse(readFileSync(join(root, 'publications.json'))).publications;
const expected = {
  id: 'blip3d',
  category: 'Vision',
  themes: ['3d'],
  title: 'BLIP-3D: Fully Open Recipe and Data for Unified Text-to-3D and Image-to-3D Generation',
  authors: [
    'Weikai Huang', 'An Yan', 'Luyu Yang', 'Jieyu Zhang', 'Ziqi Ma', 'Sijun Li',
    'Jared Darlington', 'Hongqiao Chen', 'Bohao Chen', 'Chenhao Zheng', 'Letian Zhang',
    'Silvio Savarese', 'Georgia Gkioxari', 'Zhongzheng Ren', 'Ranjay Krishna',
    'Zeyuan Chen', 'Ran Xu'
  ],
  venue: 'arXiv',
  year: '2026',
  local_video: 'img/papers/blip3d.mp4',
  image: 'img/papers/blip3d.jpg',
  poster: 'img/papers/blip3d.jpg',
  video_fit: 'contain',
  playback_rate: 1,
  arxiv_id: '2612.04855',
  github_repo: 'SalesforceAIResearch/BLIP-3D',
  // Snapshot verified through the live public GitHub API on 2026-12-07.
  github_stars: 10,
  links: {
    website: 'https://weikaih04.github.io/blip3d/',
    arxiv: 'https://arxiv.org/abs/2612.04855',
    code: 'https://github.com/SalesforceAIResearch/BLIP-3D',
    models: 'https://huggingface.co/weikaih/BLIP-3D',
    data: 'https://huggingface.co/datasets/weikaih/BLIP-3D-data',
    demo: 'https://huggingface.co/spaces/weikaih/BLIP-3D',
    video: 'https://weikaih04.github.io/blip3d/assets/video/blip3d_demo.mp4'
  },
  selected: true,
  tldr: 'Unifies text, single-image, and unposed multi-view inputs for 3D generation with full PBR materials, trained on 1.92M assets. Binds attributes to the correct parts in 90% of compositional text prompts vs. 58% for TRELLIS-text; fully open weights, data, training recipe, and benchmark.'
};

test('BLIP-3D leads selected publications with exact metadata, unmarked authors and links', () => {
  assert.equal(new Set(publications.map(p => p.id)).size, publications.length);
  assert.deepEqual(publications[0], expected);
  assert.equal(publications.filter(p => p.selected)[0].id, 'blip3d');
});

test('all baseline records retain their exact values and order at the immutable revision', () => {
  const baseline = JSON.parse(execFileSync('git', [
    'show', 'c76d65f08d84cce7d6ab8773bfd0bec92d1a6bec:publications.json'
  ], { cwd: root, encoding: 'utf8' })).publications;
  assert.deepEqual(publications.filter(p => p.id !== 'blip3d'), baseline);
});

test('renderer includes BLIP-3D first in Selected, All and 3d with bold authors, badge and full video', () => {
  const list = { innerHTML: '', querySelectorAll: () => [], addEventListener() {} };
  const context = {
    document: { getElementById: id => id === 'pubList' ? list : null, querySelectorAll: () => [] },
    location: { hash: '' }, matchMedia: () => ({ matches: true }), addEventListener() {},
    fetch: () => new Promise(() => {}), papers: publications
  };
  context.window = context;
  const source = readFileSync(join(root, 'assets/js/publications.js'), 'utf8');
  vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'globalThis.renderFilter = key => { filter = key; render(); }; PUBS = globalThis.papers; })();'), context);
  for (const filter of ['selected', 'all', '3d', 'robotics', 'multimodal']) {
    context.renderFilter(filter);
    const included = ['selected', 'all', '3d'].includes(filter);
    assert.equal(list.innerHTML.includes('id="pub-blip3d"'), included, filter);
    if (!included) continue;
    assert.equal(list.innerHTML.match(/<article class="pub" id="([^"]+)"/)[1], 'pub-blip3d', filter);
    const card = list.innerHTML.split('id="pub-blip3d"')[1].split('</article>')[0];
    assert.ok(card.includes('<span class="me">Weikai Huang</span>'));
    assert.doesNotMatch(card, /<sup>/);
    const fullAuthors = card.match(/<span class="full" hidden>(.*?) <button/)[1];
    assert.deepEqual([...fullAuthors.matchAll(/<span(?: class="me")?>(.*?)<\/span>/g)].map(m => m[1]), expected.authors);
    assert.equal((card.match(/class="stars"/g) || []).length, 1);
    assert.ok(card.includes('<a href="https://github.com/SalesforceAIResearch/BLIP-3D">Code<span class="stars">★ 10</span></a>'));
    for (const url of Object.values(expected.links)) assert.ok(card.includes(`href="${url}"`), url);
    assert.ok(card.includes('data-video="img/papers/blip3d.mp4"'));
    assert.ok(card.includes('<video src="img/papers/blip3d.mp4" muted loop playsinline preload="metadata" data-rate="1" poster="img/papers/blip3d.jpg" style="object-fit:contain"></video>'));
    assert.ok(card.includes(expected.tldr));
  }
  const styles = readFileSync(join(root, 'assets/css/style.scss'), 'utf8');
  assert.match(styles, /\.authors \.me\s*\{[^}]*font-weight:\s*(?:600|700|bold)\s*;/);
});

test('preserved video is full-duration muted H264 at 30fps with its original poster', () => {
  const hashes = {
    'img/papers/blip3d.mp4': '5a9839b1604fa1b2978658eebe7cbbc8aba7a577feac8cb1270cc02ea0f43d51',
    'img/papers/blip3d.jpg': '36727f0f3dc45fc38fbb078be4bc9e179c414645ae20087e55aec45480d1d967'
  };
  for (const [path, hash] of Object.entries(hashes)) {
    assert.equal(createHash('sha256').update(readFileSync(join(root, path))).digest('hex'), hash, path);
  }
  const probe = path => JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', join(root, path)
  ], { encoding: 'utf8' }));
  const info = probe(expected.local_video);
  assert.equal(info.streams.length, 1, 'no audio stream');
  const video = info.streams[0];
  assert.deepEqual([video.codec_type, video.codec_name, video.pix_fmt, video.width, video.height], ['video', 'h264', 'yuv420p', 960, 540]);
  assert.deepEqual([video.r_frame_rate, video.avg_frame_rate, video.nb_frames, video.nb_read_frames], ['30/1', '30/1', '2915', '2915']);
  assert.equal(Number(video.duration), 97.166667);
  assert.equal(Number(info.format.duration), 97.166667);
  const poster = probe(expected.poster).streams[0];
  assert.deepEqual([poster.codec_name, poster.width, poster.height], ['mjpeg', 960, 540]);
});
