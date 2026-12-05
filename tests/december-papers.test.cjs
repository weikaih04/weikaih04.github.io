const assert = require('node:assert/strict');
const { readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const vm = require('node:vm');

const root = join(__dirname, '..');
const publications = JSON.parse(readFileSync(join(root, 'publications.json'))).publications;
const provenance = JSON.parse(readFileSync(join(__dirname, 'fixtures/december-papers-media.json'))).papers;
const expected = [
  {
    id: 'molmo3', themes: ['3d', 'multimodal'], venue: 'Technical Report',
    title: 'Molmo3: Unifying Visual Grounding and 3D Understanding in a Fully Open Vision-Language Model',
    authors: ['Chris Dongjoo Kim*', 'Sangho Lee*', 'Christopher Clark*', 'Heeseung Yun', 'Jaehyeon Son', 'Suhwan Choi', 'Yeonseok Jung', 'Taira Anderson', 'Sangkyu Lee', 'Weikai Huang', 'Savya Khosla', 'Yue Yang', 'Vincent Shao', 'Jaemin Cho', 'Rohun Tripathi', 'Zhongzheng Ren', 'Jae Sung Park', 'Winson Han', 'Zsolt Kira', 'Gunhee Kim', 'Ranjay Krishna', 'Noah A. Smith'],
    links: {
      paper: 'https://allenai.org/papers/molmo3', website: 'https://allenai.org/blog/molmo3',
      models: 'https://huggingface.co/collections/allenai/molmo3', demo: 'https://narrative.allen.ai/molmo3',
      video: 'https://stream.mux.com/QKnVsR3MCvFwQqHjBHP2Tf127vv900H602/high.mp4'
    }
  },
  {
    id: 'complete3d', themes: ['3d'], venue: 'arXiv', arxiv_id: '2612.03578', github_repo: 'Ziruiwang409/Complete3D',
    title: 'Complete3D: Unified 3D Scene Reconstruction and Completion',
    authors: ['Zirui Wang', 'Weikai Huang', 'Jieyu Zhang', 'Xiang Li', 'James M. Rehg', 'Zhongzheng Ren'],
    links: {
      arxiv: 'https://arxiv.org/abs/2612.03578', website: 'https://complete-3d.github.io/',
      code: 'https://github.com/Ziruiwang409/Complete3D',
      video: 'https://complete-3d.github.io/static/video/qual/bde1e479ad_ours_est.mp4'
    }
  },
  {
    id: 'ivg', themes: ['multimodal'], venue: 'arXiv', arxiv_id: '2611.08286', github_repo: 'SalesforceAIResearch/Interactive-Visual-Gym',
    title: 'Interactive Visual Gym: Evaluating Visual Interaction Models with Simulated Users in Interactive Worlds',
    authors: ['Chenhao Zheng', 'Zixian Ma', 'Kai Li', 'Kanchana Ranasinghe', 'Jieyu Zhang', 'Artemis Panagopoulou', 'Weikai Huang', 'Jianxu Shangguan', 'Yuanyuan Tan', 'Silvio Savarese', 'Juan Carlos Niebles', 'Ranjay Krishna', 'Ran Xu', 'Honglu Zhou'],
    links: {
      arxiv: 'https://arxiv.org/abs/2611.08286', website: 'https://interactive-visual-gym.salesforceairesearch.com/',
      code: 'https://github.com/SalesforceAIResearch/Interactive-Visual-Gym',
      video: 'https://interactive-visual-gym.salesforceairesearch.com/technical/media/persona-skilled.mp4'
    }
  }
];

test('new publications lead in release order with verified authors, classifications, links and selection', () => {
  assert.equal(new Set(publications.map(p => p.id)).size, publications.length);
  assert.deepEqual(publications.slice(0, 3).map(p => p.id), expected.map(p => p.id));
  assert.deepEqual(provenance.map(p => p.id), expected.map(p => p.id));
  for (const entry of expected) {
    const paper = publications.find(p => p.id === entry.id);
    for (const key of ['title', 'authors', 'themes', 'venue', 'links', 'arxiv_id', 'github_repo']) {
      assert.deepEqual(paper[key], entry[key], `${entry.id}: ${key}`);
    }
    assert.equal(paper.category, 'Vision');
    assert.equal(paper.year, '2026');
    assert.equal(paper.selected, entry.id === 'molmo3');
    assert.equal(paper.playback_rate, 1);
    assert.equal(paper.poster, paper.image);
    assert.equal(paper.video_fit, 'contain');
    assert.ok(paper.authors.includes('Weikai Huang'));
    for (const key of ['award', 'additional_venue', 'additional_venues', 'github_stars', 'citations']) {
      assert.equal(paper[key], undefined, `${entry.id}: no invented ${key}`);
    }
    for (const [key, extension] of [['local_video', 'mp4'], ['image', 'jpg']]) {
      assert.equal(paper[key], `img/papers/${entry.id}.${extension}`);
      assert.ok(statSync(join(root, paper[key])).size > 0);
    }
  }
});

test('existing renderer selects only Molmo3, includes all new cards in All and preserves theme filters at rate 1', () => {
  const list = { innerHTML: '', querySelectorAll: () => [], addEventListener() {} };
  const context = {
    document: { getElementById: id => id === 'pubList' ? list : null, querySelectorAll: () => [] },
    location: { hash: '' }, matchMedia: () => ({ matches: true }), addEventListener() {},
    fetch: () => new Promise(() => {})
  };
  context.window = context;
  const source = readFileSync(join(root, 'assets/js/publications.js'), 'utf8');
  vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'globalThis.renderFilter = key => { filter = key; render(); }; PUBS = globalThis.papers; })();'), Object.assign(context, { papers: publications }));
  for (const filter of ['selected', 'all', '3d', 'multimodal', 'robotics']) {
    context.renderFilter(filter);
    for (const entry of expected) {
      const included = filter === 'selected' ? entry.id === 'molmo3' : filter === 'all' || entry.themes.includes(filter);
      assert.equal(list.innerHTML.includes(`id="pub-${entry.id}"`), included, `${filter}: ${entry.id}`);
      if (included) {
        const card = list.innerHTML.split(`id="pub-${entry.id}"`)[1].split('</article>')[0];
        assert.ok(card.includes(`src="img/papers/${entry.id}.mp4"`));
        assert.ok(card.includes('data-rate="1"'));
        assert.ok(card.includes(`poster="${publications.find(p => p.id === entry.id).image}"`));
        assert.ok(card.includes('style="object-fit:contain"'));
        assert.ok(card.includes('<span class="me">Weikai Huang</span>'));
      }
    }
  }
});

function mediaRenderer(source) {
  const context = {
    document: { getElementById: () => null, querySelectorAll: () => [] },
    fetch: () => new Promise(() => {})
  };
  context.window = context;
  vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'globalThis.renderMedia = mediaHTML; })();'), context);
  return context.renderMedia;
}

test('optional video poster is escaped and only exact contain enables the fixed fit style', () => {
  const render = mediaRenderer(readFileSync(join(root, 'assets/js/publications.js'), 'utf8'));
  const paper = { id: 'test', title: 'Test', local_video: 'test.mp4' };
  const original = render(paper);
  const poster = 'poster.jpg?x="<>&';
  assert.equal(render({ ...paper, poster }), original.replace('data-rate="1"', 'data-rate="1" poster="poster.jpg?x=&quot;&lt;&gt;&amp;"'));
  assert.equal(render({ ...paper, video_fit: 'contain' }), original.replace('data-rate="1"', 'data-rate="1" style="object-fit:contain"'));
  for (const video_fit of [undefined, null, '', 'cover', 'fill', 'CONTAIN', 'contain;position:fixed', 'contain" onload="alert(1)', ['contain'], {}]) {
    assert.equal(render({ ...paper, video_fit }), original);
  }
});

test('existing publication records and their rendered media remain unchanged', () => {
  const baseline = path => execFileSync('git', ['show', `8b2c1ba1ef2e4d88ad207858412505414a9ddd54:${path}`], { cwd: root, encoding: 'utf8' });
  const existing = JSON.parse(baseline('publications.json')).publications;
  assert.deepEqual(publications.filter(p => !expected.some(entry => entry.id === p.id)), existing);
  const original = mediaRenderer(baseline('assets/js/publications.js'));
  const current = mediaRenderer(readFileSync(join(root, 'assets/js/publications.js'), 'utf8'));
  for (const paper of existing) {
    assert.equal(paper.poster, undefined, paper.id);
    assert.equal(paper.video_fit, undefined, paper.id);
    assert.equal(current(paper), original(paper), paper.id);
  }
});

test('complete demo assets preserve source duration, frame count and aspect ratio in readable muted H264', () => {
  const probe = path => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', join(root, path)]));
  for (const media of provenance) {
    const paper = publications.find(p => p.id === media.id);
    assert.equal(media.source_url, paper.links.video);
    assert.equal(media.video, paper.local_video);
    assert.equal(media.poster, paper.image);
    assert.equal(media.playback_rate, 1);
    const buffer = readFileSync(join(root, media.video));
    assert.equal(buffer.length, media.output.bytes);
    assert.equal(createHash('sha256').update(buffer).digest('hex'), media.output.sha256);
    const info = probe(media.video);
    assert.equal(info.streams.length, 1);
    const video = info.streams[0];
    assert.deepEqual([video.codec_type, video.codec_name, video.pix_fmt], ['video', 'h264', 'yuv420p']);
    assert.deepEqual([video.width, video.height], [media.output.width, media.output.height]);
    assert.ok(Math.abs(Number(info.format.duration) - media.source.duration_seconds) < 0.15);
    assert.ok(Math.abs(video.width / video.height - media.source.width / media.source.height) < 0.01);
    assert.equal(Number(video.nb_frames), media.source.frames);
    assert.equal(video.r_frame_rate, media.source.frame_rate);
    assert.ok(media.poster_seconds > 0 && media.poster_seconds < media.source.duration_seconds);
    const poster = probe(media.poster).streams[0];
    assert.deepEqual([poster.codec_name, poster.width, poster.height], ['mjpeg', video.width, video.height]);
    assert.ok(buffer.indexOf(Buffer.from('moov')) < buffer.indexOf(Buffer.from('mdat')), 'faststart metadata precedes video');
    execFileSync('ffmpeg', ['-v', 'error', '-i', join(root, media.video), '-f', 'null', '-']);
  }
});
