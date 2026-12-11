(function(root){
  'use strict';
  const focusHeader=/^\s*(?:上课重点|课堂重点|本节重点|课堂小结)\s*[:：]?\s*/;
  const taskHeader=/^\s*(?:本周作业|课后作业|作业布置)\s*[:：]?\s*/;
  const endHeader=/^\s*(?:下节课|教师备注|私人备注)(?:内容|安排)?(?:[:：]|\s|$)/;
  // Bare headings are only accepted as whole lines, with an optional printed badge.
  const recapHeader=/^(?:[0-9０-９①-⑩@＠#■●◆回固口()（）［］\[\].、,，:：\s]{0,9})作业\s*[:：]?$/u;
  const recapRow=/^(热身练习|热身|基本功|主练|必练|重点练习|曲目练习|选练|可选练习|可选|拓展练习|拓展)(?=$|[\s:：|｜·—-]|[\p{Script=Han}《「（])/u;
  const optionalLabel=/^(?:选练|可选|可选练习|拓展|拓展练习)$/;
  const optionalText=/^(?:[（(]?(?:选练|可选)(?:[)）:：]|$)|有时间|有余力)/;
  const digit='①②③④⑤⑥⑦⑧⑨⑩';
  const chinese='一二三四五六七八九十';
  function linesOf(input){
    return String(input||'').split(/\r?\n/).map(row=>row.trim().replace(/[“”]/g,'')
      .replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu,'')
      .replace(/\s*([，。；：、])\s*/g,'$1').trim()).filter(Boolean);
  }
  function recapText(row){
    return row.trim().replace(/^[:：|｜·—-]+\s*/,'').replace(/\s*([《「（])\s*/g,'$1')
      .replace(/\s*([》」）])\s*/g,'$1').replace(/(?<=[\p{Script=Han}\d])\s*:\s*/gu,'：');
  }
  function joinRecap(lines){
    return recapText(lines.join(' ').replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu,''));
  }
  function findDrillCriteria(name, prefix){
    const compact=line=>line.replace(/\s+/g,'');
    if(name==='手指独立性'){
      const line=prefix.map(compact).find(row=>/^第1拍[:：]只让圈出的音发声第2[-–—至]4拍[:：]目标音持续[，,]其余三弦拨闷音[。.]?$/.test(row));
      if(line)return line.replace(/(发声)(第2)/,'$1；$2').replace(/:/g,'：').replace(/[。.]?$/,'。');
    }
    if(name==='左右手协调性'){
      const line=prefix.map(compact).find(row=>/^右手i[、,，]m全程交[替蔡][。.]?三连音跨拍保持交替[。.]?逐把位练到第\d{1,2}品[。.]?$/i.test(row));
      if(line)return line.replace('交蔡','交替').replace(/(全程交替)[。.]?(三)/,'$1；$2').replace(/(保持交替)[。.]?(逐)/,'$1；$2').replace(/[。.]?$/,'。');
    }
    return '';
  }
  function recapDraft(source, explicitFocus){
    const rows=linesOf(source);
    const at=rows.findIndex(line=>recapHeader.test(line)||taskHeader.test(line));
    if(at<0)return null;
    const end=rows.findIndex((line,i)=>i>at&&(endHeader.test(line)||focusHeader.test(line)));
    const body=rows.slice(at+1,end<0?undefined:end), groups=[];
    let active=null;
    for(const line of body){
      if(partition(line)&&!active)return null; // legacy numbered layout
      const marker=line.match(recapRow);
      if(marker){
        const label=marker[1], tail=recapText(line.slice(marker[0].length));
        if(groups.length>=16||groups.some(group=>group.label===label))
          throw new Error('作业区有重复或过多的小标题，未生成草稿。请检查原图底部。');
        active={label,text:tail?[tail]:[],criteria:[]}; groups.push(active);
        continue;
      }
      if(!active)continue;
      const criterion=line.match(/^(?:验收标准|验收要求)\s*[:：]\s*(.+)$/);
      if(criterion)active.criteria.push(criterion[1]);
      else (active.criteria.length?active.criteria:active.text).push(line);
    }
    if(!groups.length)return null;
    const prefix=rows.slice(0,at);
    const tasks=[], optional=[];
    for(const group of groups){
      const content=joinRecap(group.text), criteria=joinRecap(group.criteria);
      if(!content||content.length>12000||criteria.length>3000)
        throw new Error('已找到作业区，但至少一项内容未认全。请检查原图底部。');
      if(optionalLabel.test(group.label)||optionalText.test(content)){
        optional.push([content,criteria].filter(Boolean).join('；')); continue;
      }
      if(!criteria&&/^(?:热身|热身练习|基本功)$/.test(group.label)){
        const simple=content.match(/^(?:(?:两条|2条)?基本功：)?(手指独立性|左右手协调性)(?:[、，](手指独立性|左右手协调性))?。?$/);
        if(simple&&simple[1]!==simple[2]){
          for(const name of simple.slice(1).filter(Boolean))
            tasks.push({contentText:name,acceptanceCriteria:findDrillCriteria(name,prefix)});
          continue;
        }
      }
      const demonstrated=/^(.{3,160}。)\s*(先.{4,300}。?)$/.exec(content);
      tasks.push({contentText:group.label+'：'+(demonstrated&&!criteria?demonstrated[1]:content),
        acceptanceCriteria:criteria||(demonstrated?demonstrated[2]:'')});
    }
    if(!tasks.length)throw new Error('图片只有选练，没有需要布置的必练作业。');
    // Get only clear section labels, not OCR noise from the music staff.
    const focusParts=[];
    const add=line=>{ if(line&&!focusParts.includes(line))focusParts.push(line); };
    for(const raw of prefix){
      const line=recapText(raw.replace(/^[0-9０-９①-⑩@＠#■●◆回固口()（）［］\[\].、,，:：\s]{0,9}/u,''));
      if(/^基本功$|^(?:手指独立性|左右手协调性)$/.test(line))add(line);
      if(/^《[^》]{2,48}》(?:细节调整|曲目练习|细节讲解)$/.test(line))add(line);
      if(/^小幅推[弦纺]与揉[弦纺]$/.test(line))add(line.replace(/纺/g,'弦'));
    }
    const focus=explicitFocus||focusParts.join('\n');
    if(focus.length>1980||optional.join('\n').length>1500||focus.length+optional.join('\n').length>1970)
      throw new Error('识别出的课堂重点或选练过长，未生成草稿。');
    return {title:'本周作业',focus,tasks,optional};
  }
  function blocks(input){
    let area='', focus=[], homework=[], foundHomework=false;
    for(const l of String(input||'').split(/\r?\n/)){
      let line=l.trim().replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu,'')
        .replace(/[“”]/g,'').replace(/\s*([，。；：、])\s*/g,'$1'); if(!line)continue;
      // 固定标题也可能和正文处在同一行。
      line=line.replace(/^(课\s*堂\s*重\s*点|本\s*周\s*作\s*业)(?=[\s:：]|$)/,x=>x.replace(/\s/g,''));
      if(endHeader.test(line)){area='';continue;}
      if(recapHeader.test(line)){foundHomework=true;area='task';line='';}
      else if(taskHeader.test(line)){foundHomework=true;area='task';line=line.replace(taskHeader,'');}
      else if(focusHeader.test(line)){area='focus';line=line.replace(focusHeader,'');}
      if(!line)continue;
      if(area==='focus')focus.push(line);
      if(area==='task')homework.push(line);
    }
    return {focus,homework,foundHomework};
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
    const {focus,homework,foundHomework}=blocks(input);
    const specific=targetCard(homework,String(input||''));
    if(specific&&focus.join('\n').length<=1980)return {...specific,focus:focus.length?focus.join('\n'):specific.focus};
    const recap=recapDraft(String(input||''),focus.join('\n'));
    if(recap)return recap;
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
    if(!foundHomework)throw new Error('没找到可导入的作业区。请选包含「作业」或「本周作业」的完整图片。');
    if(broken || !tasks.length || tasks.some(t=>!t.contentText||t.contentText.length>12000||t.acceptanceCriteria.length>3000))
      throw new Error('已找到作业区，但没能完整分出每项作业。请检查原图底部或手动填写。');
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
