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
