'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {parse}=require('../teaching-homework-image.js');
test('reads only labeled blocks, preserving order and leaving absent criteria blank',()=>{
  const value=parse('课次\n课堂重点：附点\n扫弦\n本周作业：\n第①部分 前奏 / 间奏\n第②部分 主歌一\n验收标准：先弹准附点，再弹唱\n第③部分 主歌二\n护住琴弦，只练右手\n第四部分④ 指板探索\n下节课安排：不导入');
  assert.equal(value.focus,'附点\n扫弦');
  assert.equal(value.tasks.length,4);
  assert.equal(value.tasks[0].acceptanceCriteria,'');
  assert.equal(value.tasks[1].acceptanceCriteria,'先弹准附点，再弹唱');
  assert.equal(value.tasks[2].contentText,'主歌二\n护住琴弦，只练右手');
  assert.equal(value.tasks[3].contentText,'指板探索');
});
test('rejects missing headings, duplicates, gaps, and empty items',()=>{
  for (const text of ['1. 前奏','本周作业\n2. 主歌','本周作业\n1. 前奏\n3. 主歌','本周作业\n1. 前奏\n1. 主歌','本周作业\n第①部分'])assert.throws(()=>parse(text));
});
test('split the illustrated two-column footer in row order',()=>{
  const value=parse('附 点 八 分 + 十 六 分\n左 手 护 弦 ， 不 按 和 弦\n本 周作 业\n@ 前奏 / 间奏 边弹边唱唱名 @ 主 歌 一 先弹准附点，再弹唱\n@ 主 歌 二 护住酚 弦，只练右手 @ 指板探索 全关全对，再提速');
  assert.deepEqual(value.tasks.map(x=>x.contentText),['前奏 / 间奏','主歌一','主歌二','指板探索']);
  assert.equal(value.tasks[2].acceptanceCriteria,'护住琴弦，只练右手');
  assert.match(value.focus,/主歌二：左手护弦，不按和弦/);
  assert.throws(()=>parse('本周作业\n② 甲 ① 乙\n③ 丙 ④ 丁'));
});
test('recognizes the real recap layout without numbering and keeps choices out of required stages',()=>{
  const r=parse('教师课\n回 基本 功\n1 手指 独立 性\n第 1 拍 : 只 让 圈 出 的 音 发 声 ”第 2-4 拍 : 目标 音 持续 ， 其 余 三 弦 拨 闷 音\n2 ， 左 右手 协调 性\n右手 i、m 全 程 交 蔡 ”三 连 音 跨 拍 保持 交替 。 逐 把 位 练 到 第 12 品\n回 《示例曲》 细 节 调整\n(03 小 幅 推 纺 与 揉 弦\n@ 作业\n热身 ”两 条 基本 功 : 手指 独立 性 、 左 右手 协调 性 。\n主 练 ” 按 原 来 的 易 错 片段 图 打磨 《示例曲》。先 分 段 ， 接 上 前 一 句 ， 再 用 原版 对 照\n小 幅 推 弦 。\n选 练 ”有 时 间 再 试 《另一首》 前 奏 。');
  assert.deepEqual(r.tasks.map(t=>t.contentText),['手指独立性','左右手协调性','主练：按原来的易错片段图打磨《示例曲》。']);
  assert.deepEqual(r.tasks.map(t=>t.acceptanceCriteria),['第1拍：只让圈出的音发声；第2-4拍：目标音持续，其余三弦拨闷音。','右手i、m全程交替；三连音跨拍保持交替；逐把位练到第12品。','先分段，接上前一句，再用原版对照小幅推弦。']);
  assert.deepEqual(r.optional,['有时间再试《另一首》前奏。']);
  assert.match(r.focus,/《示例曲》细节调整/);
  assert.match(r.focus,/小幅推弦与揉弦/);
});
test('accepts separate headings and text, leaving unwritten acceptance standards blank',()=>{
  const r=parse('课堂重点：保持脉搏\n05 作业\n热身\n双指练习\n可选\n跟伴奏试听\n主练\n慢练前奏\n下节课安排：不应识别');
  assert.deepEqual(r.tasks,[{contentText:'热身：双指练习',acceptanceCriteria:''},{contentText:'主练：慢练前奏',acceptanceCriteria:''}]);
  assert.deepEqual(r.optional,['跟伴奏试听']);
  assert.equal(r.focus,'保持脉搏');
});
test('recognizes numbered items under a bare heading; fails closed when partial or only elective',()=>{
  assert.equal(parse('05 作业\n1. 前奏').tasks[0].contentText,'前奏');
  for(const source of ['没有作业\n热身\n空弦','课堂拓展\n主练：前奏','05 作业\n主练：前奏\n主练：间奏','作业\n选练：前奏','作业\n主练\n选练：另一首','作业'])
    assert.throws(()=>parse(source));
});
