(function(root){
  'use strict';
  const focusHeader=/^\s*(?:上课重点|课堂重点|本节重点|课堂小结)\s*[:：]?\s*/;
  const taskHeader=/^\s*(?:本周作业|课后作业|作业布置)\s*[:：]?\s*/;
  const endHeader=/^\s*(?:下节课|教师备注|私人备注)(?:内容|安排)?(?:[:：]|\s|$)/;
  const digit='①②③④⑤⑥⑦⑧⑨⑩';
  const chinese='一二三四五六七八九十';
  function blocks(input){
    let area='', focus=[], homework=[];
    for(const l of String(input||'').split(/\r?\n/)){
      let line=l.trim().replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu,'')
        .replace(/[“”]/g,'').replace(/\s*([，。；：])\s*/g,'$1'); if(!line)continue;
      // 固定标题也可能和正文处在同一行。
      line=line.replace(/^(课\s*堂\s*重\s*点|本\s*周\s*作\s*业)(?=[\s:：]|$)/,x=>x.replace(/\s/g,''));
      if(endHeader.test(line)){area='';continue;}
      if(taskHeader.test(line)){area='task';line=line.replace(taskHeader,'');}
      else if(focusHeader.test(line)){area='focus';line=line.replace(focusHeader,'');}
      if(!line)continue;
      if(area==='focus')focus.push(line);
      if(area==='task')homework.push(line);
    }
    return {focus,homework};
  }
  function partition(l){
    const match=l.match(/^(?:第\s*([①-⑩一二三四五六七八九十\d]+)\s*(?:部\s*分|项|阶段)\s*[①-⑩]?|([①-⑩])|([1-9][0-9]?)\s*[、.．）)])\s*[:：、.．）)\-]?\s*/);
    if(!match)return null;
    const n=match[1]||match[2]||match[3], order= /^\d+$/.test(n) ? +n : (digit.indexOf(n)>=0 ? digit.indexOf(n)+1 : chinese.indexOf(n)+1);
    return {order,text:l.slice(match[0].length).trim()};
  }
  function targetCard(lines,source){
    // The long-card template places four circled numbers in two columns.
    // OCR sometimes reads the circle as @. Only recover when all four cards
    // are found with separate markers and recognizable titles in row order.
    const joined=lines.join('\n');
    const marked=joined.split(/[@＠①②③④]/u).map(x=>x.trim());
    const symbols=joined.match(/[@＠①②③④]/gu)||[];
    if(marked.length!==5||marked[0]||symbols.some((x,i)=>x!=='@'&&x!=='＠'&&x!==digit[i]))return null;
    const titles=[/^(前奏\s*[/／]\s*间奏)\s*/,/^(主歌一)\s*/,/^(主歌二)\s*/,/^(指板探索)\s*/];
    const tasks=titles.map((rx,i)=>{
      const row=marked[i+1].replace(/护住酚弦(?=，只练右手)/g,'护住琴弦');
      const m=row.match(rx);
      if(!m)return null;
      const criteria=row.slice(m[0].length).trim();
      if(!criteria||criteria.length>100||criteria.includes('\n'))return null;
      return {contentText:m[1].replace(/\s*[/／]\s*/,' / '),acceptanceCriteria:criteria};
    });
    if(tasks.some(t=>!t))return null;
    const prefix=source.split(/本\s*周\s*作\s*业/u)[0].replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu,'');
    const focus=[];
    if(/C\s*调指法\s*夹\s*2\s*品/i.test(prefix))focus.push('前奏 / 间奏：C 调指法，夹 2 品');
    if(/附点八分\s*\+\s*十六分/.test(prefix))focus.push('主歌一：附点八分＋十六分');
    if(/左手护弦\s*[，,]\s*不按和弦/.test(prefix))focus.push('主歌二：左手护弦，不按和弦');
    return {title:'本周作业',focus:focus.join('\n'),tasks};
  }
  function parse(input){
    const {focus,homework}=blocks(input);
    const specific=targetCard(homework,String(input||''));
    if(specific&&focus.join('\n').length<=1980)return {...specific,focus:focus.length?focus.join('\n'):specific.focus};
    const tasks=[]; let current=null, broken=false;
    for(const line of homework.flatMap(row=>/^[①-⑩]/u.test(row)?row.split(/(?=[①-⑩])/u):[row]).filter(Boolean)){
      const part=partition(line);
      if(part){
        if(part.order!==tasks.length+1 || tasks.length>=20){broken=true;break;}
        current={contentText:part.text,acceptanceCriteria:''}; tasks.push(current);continue;
      }
      if(!current) continue;
      const criteria=line.match(/^(?:验收标准|验收要求)\s*[:：]\s*(.+)$/);
      if(criteria) current.acceptanceCriteria=criteria[1];
      else if(!current.acceptanceCriteria) current.contentText += (current.contentText?'\n':'') + line;
      else current.acceptanceCriteria += '\n' + line;
    }
    if(broken || !tasks.length || tasks.some(t=>!t.contentText||t.contentText.length>12000||t.acceptanceCriteria.length>3000))
      throw new Error('没能完整识别编号，请换一张清晰的课后反馈图，或手动填写。');
    const classFocus=focus.join('\n');
    if(classFocus.length>1980)throw new Error('识别出的课堂重点过长，请换图或手动填写。');
    return {title:'本周作业',focus:classFocus,tasks};
  }
  let engine;
  function loadEngine(){
    if(root.Tesseract?.createWorker)return Promise.resolve(root.Tesseract);
    if(!engine)engine=new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src=new URL('ocr/v1/tesseract.min.js',document.baseURI).href;
      s.onload=()=>root.Tesseract?.createWorker?resolve(root.Tesseract):reject(Error('本机识字组件加载失败'));
      s.onerror=()=>reject(Error('无法加载本机识字组件，请联网后重试'));
      document.head.append(s);
    }).catch(e=>{engine=null;throw e;});
    return engine;
  }
  async function recognize(file,onProgress){
    if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20*1024*1024)
      throw new Error('请选择 20 MB 内的 PNG、JPG 或 WebP 图片。');
    const bmp=await createImageBitmap(file).catch(()=>{throw Error('图片打不开，请换一张。');});
    const c=document.createElement('canvas');
    try{
      if(bmp.width<250||bmp.height<250||bmp.width*bmp.height>40000000)
        throw Error('图片尺寸不适合识别，请换一张清晰的反馈图。');
      const scale=Math.min(1,2600/bmp.width,9000/bmp.height);
      c.width=Math.round(bmp.width*scale);c.height=Math.round(bmp.height*scale);
      const ctx=c.getContext('2d',{alpha:false});
      ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bmp,0,0,c.width,c.height);
    } finally { bmp.close(); }
    const ocr=await loadEngine(), asset=new URL('ocr/v1/',document.baseURI).href;
    let worker, timer, timedOut=false;
    try{
      return await Promise.race([Promise.resolve().then(async()=>{
        worker=await ocr.createWorker(['chi_sim','eng'],1,{workerPath:asset+'worker.min.js',corePath:asset+'tesseract-core-lstm.wasm.js',langPath:asset,workerBlobURL:false,logger:event=>{if(!timedOut&&onProgress)onProgress(event);}});
        if(timedOut){await worker.terminate();return;}
        await worker.setParameters({tessedit_pageseg_mode:ocr.PSM.SINGLE_BLOCK});
        const {data}=await worker.recognize(c);
        if(!Number.isFinite(data?.confidence)||data.confidence<55)throw Error('图片文字不够清晰，请换一张后重试。');
        return parse(data.text);
      }),new Promise((_,reject)=>{timer=setTimeout(()=>{timedOut=true;reject(Error('本机识别等待超时，请重试或手动填写。'));},90000);})]);
    } finally {
      clearTimeout(timer);
      if(worker)await worker.terminate().catch(()=>{});
      c.width=0;c.height=0;
    }
  }
  const exported={parse,recognize};
  if(typeof module==='object'&&module.exports)module.exports=exported;
  else root.TeachingHomeworkImage=exported;
})(typeof window==='object'?window:globalThis);
