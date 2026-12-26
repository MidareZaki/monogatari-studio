  var timeline = initStoryTimeline();
  renderList(false);
  /* 相对故事日与独立纪年共用一条分钟轴，不改章节或大纲顺序。 */
  function initStoryTimeline() {
    const DAY = 1440, UNIT = 168, WIDTH = 202, HEIGHT = 108;
    const MIN = -1000000 * DAY, MAX = 999999 * DAY - 1;
    const calendar = () => chron().calendar;
    const bound = t => {
      const c=calendar();
      return clamp(Math.round(t),minutesOf({y:-999999,m:1,d:1},c),minutesOf({y:1000000,m:1,d:1},c)-1);
    };
    const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
    const valid = Number.isFinite;
    const tab = document.createElement("button");
    tab.className = "lore-tab";
    tab.type = "button";
    tab.dataset.ltab = "timeline";
    tab.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h3m4 0h6m4 0h3M7 10V4h5m5 10v6h-5"/><circle cx="7" cy="12" r="2"/><circle cx="17" cy="12" r="2"/></svg>时间线';
    $("#loreTabs").appendChild(tab);
    const pane = document.createElement("div");
    pane.className = "st-pane";
    pane.hidden = true;
    pane.innerHTML = `
      <div class="st-tools">
        <label class="st-nav" title="按时间定位节点">
          <svg class="ico" viewBox="0 0 24 24"><use href="#i-list"/></svg>
          <span id="stCount">0 个节点</span><i></i>
          <select id="stJump" aria-label="按时间定位节点"></select>
        </label>
        <span class="st-sep"></span>
        <button data-cmd="calendar" class="st-cal-name" id="stName" title="打开纪年设置"></button>
        <div class="st-scales" aria-label="切换时间刻度"><button data-cmd="year">年</button><button data-cmd="month">月</button><button data-cmd="day">日</button></div>
        <div class="st-grow"></div>
        <div class="st-add-grp" role="group" aria-label="新建时间线条目">
          <button type="button" class="st-add-btn" data-cmd="newPoint" title="添加独立时间点">＋ 独立时间点</button>
          <button type="button" class="st-add-btn" data-cmd="newOutline" title="添加大纲节点（同步到大纲与伏笔）">＋ 大纲节点</button>
        </div>
        <span class="st-sep"></span>
        <button data-cmd="undo" title="撤销时间或布局调整" aria-label="撤销时间或布局调整"><svg class="ico" viewBox="0 0 24 24"><use href="#i-undo"/></svg></button>
        <button data-cmd="redo" title="重做时间或布局调整" aria-label="重做时间或布局调整"><svg class="ico" viewBox="0 0 24 24"><use href="#i-redo"/></svg></button>
        <span class="st-sep"></span>
        <button data-cmd="tidy" title="按时间重新排列气泡，保留事件时间和原大纲顺序" aria-label="整理布局"><svg class="ico" viewBox="0 0 24 24"><path d="M3 12h18M7 9V6m10 9v3"/><rect x="3" y="2" width="8" height="4" rx="1"/><rect x="13" y="18" width="8" height="4" rx="1"/></svg><span>整理布局</span></button>
        <span class="st-sep"></span>
        <button data-cmd="minus" title="缩小" aria-label="缩小">−</button>
        <button data-cmd="one" id="stPct" title="还原至 100%">100%</button>
        <button data-cmd="plus" title="放大" aria-label="放大">＋</button>
        <button data-cmd="fit" title="显示全部节点" aria-label="显示全部节点"><svg class="ico" viewBox="0 0 24 24"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="2"/></svg><span>全览</span></button>
      </div>
      <div id="stCanvas" class="st-canvas" tabindex="0" role="region" aria-label="剧情时间线，双击空白处添加，拖动气泡排版，拖动箭头改时间">
        <svg class="st-lines" width="100%" height="100%"></svg>
        <div class="st-bubbles"></div>
        <div id="stEmpty" class="st-empty" hidden>
          <button data-cmd="first"><b>＋</b><span>添加第一个时间点</span></button>
          <small>时间点单独保存，也可以只标记一个年份</small>
        </div>
        <div id="stTip" class="st-tip" hidden></div>
      </div>
      <div class="st-overview" id="stOverview" title="拖动或点击快速定位时间段"><canvas id="stOverviewCvs"></canvas></div>
      <div class="st-hint"><span>滚轮缩放 · 拖动空白平移 · 双击添加</span><span>单击编辑 · 拖气泡排版 · 拖箭头改时间</span></div>`;
    $("#loreLeftCol").prepend(pane);
    const surface = $("#stCanvas"), svg = $(".st-lines", pane), cards = $(".st-bubbles", pane);
    const picker = $("#stJump"), hint = $("#stTip"), empty = $("#stEmpty");
    let rows = [], source = null, book = null;
    let blankPress = true, lastBlank = true;
    const positions = new Map();
    let lastFilter = "", drag = null, frame = 0, undo = [], redo = [];
    let zoom = 1, middle = DAY / 2, panY = 0, autoFit = true, follow = "";
    let width = 0, height = 0;
    const unit = () => UNIT * zoom / DAY;
    const size = () => clamp(zoom,.86,1.18);
    const axis = () => height / 2 + panY;
    const toX = t => width / 2 + (t - middle) * unit();
    const toTime = x => middle + (x - width / 2) / unit();
    const day = t => Math.floor(t / DAY) + 1;
    const clock = t => {
      const m = ((t % DAY) + DAY) % DAY;
      return String(Math.floor(m / 60)).padStart(2,"0") + ":" + String(m % 60).padStart(2,"0");
    };
    const stamp = (t,o) => labelDate(atDate(t,calendar()),hasPoint(o)?o.precision:"minute",calendar());
    const time = (item,i) => hasPoint(item) ? minutesOf(item.at,calendar()) : valid(item.storyTime) ? Math.round(item.storyTime) : i * DAY + DAY / 2;
    function snapMark(o,t,fine) {
      const c=calendar(),p=o.precision;
      if(p==="minute") return bound(snapped(t,fine));
      const a=normalizeAt(atDate(bound(t),c),p);
      const start=minutesOf(a,c);
      const len=p==="year" ? jan(a.y+1,c)-jan(a.y,c) : p==="month" ? monthLen(a.y,a.m,c) : 1;
      if(t-start < len*720) return start;
      return bound(start+len*1440)===start+len*1440 ? start+len*1440 : start;
    }
    const snapped = (t, fine) => {
      const step = fine ? 1 : zoom >= 5 ? 5 : zoom >= .45 ? 15 : zoom >= .12 ? 60 : 360;
      return bound(Math.round(t / step) * step);
    };
    const toneKey = o => hasPoint(o) && o.tone==="jade" ? "jade" : Object.prototype.hasOwnProperty.call(TONE_TYPES, o.tone) ? o.tone : "setup";
    const state = o => [hasPoint(o)?time(o,0):o.storyTime,o.bubbleX,o.bubbleY,hasPoint(o)?o.precision:undefined];
    function apply(o,values) {
      if (hasPoint(o)) {
        o.precision=values[3];
        o.at=normalizeAt(atDate(values[0],calendar()),o.precision);
      } else if (valid(values[0])) o.storyTime=values[0];
      else delete o.storyTime;
      if(valid(values[1])) o.bubbleX=values[1]; else delete o.bubbleX;
      if(valid(values[2])) o.bubbleY=values[2]; else delete o.bubbleY;
      o.updated=nowStr();
    }
    function commit(changes) {
      const edits = changes.map(([o, next]) => ({ o, old:state(o), next }))
        .filter(x => x.old.some((v,i) => v !== x.next[i]));
      if (!edits.length) return;
      edits.forEach(x => apply(x.o,x.next));
      undo.push(edits);
      if (undo.length > 60) undo.shift();
      redo = [];
      changed();
    }
    function replay(forward) {
      const a = forward ? redo : undo, b = forward ? undo : redo;
      const edits = a.pop();
      if (!edits) return;
      edits.forEach(x => apply(x.o, forward ? x.next : x.old));
      b.push(edits);
      changed();
      fit();
    }
    function changed() {
      data.updated = nowStr();
      renderList(false);
      syncEditor();
      persistSoon();
    }
    function show(on) {
      if (pane.hidden === !on) return;
      if (drag) finish(null, true);
      pane.hidden = !on;
      $("#btnLoreAdd").textContent = on ? "＋ 添加时间点" : "＋ 新建";
      $("#loreSearch").placeholder = on ? "搜索时间、事件…" : "搜索角色、设定、伏笔…";
      $("#loreLeftCol").classList.toggle("st-active",on);
      if (!on) follow = "";
    }

    // Compute in unscaled logical pixels. The same coordinates drive hit regions, cards and lines.
    function layout(items) {
      const index = new Map(currentList().map((o,i) => [o,i]));
      const result = items.map(o => {
        const i = index.get(o);
        const t = time(o,i);
        return { o, i, t, x:t * UNIT / DAY, dx:0, y:0, manual: valid(o.bubbleX) && valid(o.bubbleY) };
      }).sort((a,b) => a.t-b.t || a.i-b.i);
      const occupied = new Map();
      function laneKey(x) { return Math.floor(x/(WIDTH+14)); }
      function reserve(r) {
        const k = laneKey(r.x + r.dx);
        if (!occupied.has(k)) occupied.set(k,[]);
        occupied.get(k).push(r);
      }
      result.forEach(r => {
        if (!r.manual) return;
        r.dx = clamp(r.o.bubbleX,-10000000,10000000);
        r.y = (r.o.bubbleY < 0 ? -1 : 1) * clamp(Math.abs(r.o.bubbleY), HEIGHT/2+42,10000000);
        reserve(r);
      });
      result.forEach((r,j) => {
        if (r.manual) return;
        r.dx = j % 2 ? -21 : 21;
        const x = r.x+r.dx, k = laneKey(x);
        const near = [k-1,k,k+1].flatMap(l => occupied.get(l) || []).filter(a => Math.abs(a.x+a.dx-x)<WIDTH+14);
        const blocked = new Set();
        for (const other of near) {
          const n = Math.round((Math.abs(other.y)-120)/(HEIGHT+18));
          for(let m=Math.max(0,n-1); m<=n+1; m++) {
            if (Math.abs(120+m*(HEIGHT+18)-Math.abs(other.y))<HEIGHT+12)
              blocked.add((m+1)*Math.sign(other.y));
          }
        }
        const sign = j % 2 ? 1 : -1;
        let lane = 1;
        while (blocked.has(lane) && blocked.has(-lane)) lane++;
        r.y = (blocked.has(sign*lane) ? -sign : sign) * (120+(lane-1)*(HEIGHT+18));
        reserve(r);
      });
      return result;
    }
    function render(items) {
      if (drag) finish(null,true);
      const context = activeFilter + "\n" + searchQuery;
      if (book !== data || source !== data.outlines || context !== lastFilter) {
        autoFit = true;
        follow = "";
        if (book !== data || source !== data.outlines) {
          undo = []; redo = [];
        }
      }
      book = data;
      source = data.outlines;
      lastFilter = context;
      rows = layout(items);
      if (!rows.length) autoFit = true;
      $("#stCount").textContent = items.length + " 项";
      $("#stName").textContent = calendar().name+" ▾";
      picker.innerHTML = '<option value="">按时间定位…</option>' + rows.map(r =>
        '<option value="' + esc(r.o.id) + '">' + esc(stamp(r.t,r.o)) + '　' + esc(r.o.title || (hasPoint(r.o)?"独立时间点":"未命名节点")) + '</option>'
      ).join("");
      picker.disabled = !rows.length;
      $('[data-cmd="undo"]',pane).disabled = !undo.length;
      $('[data-cmd="redo"]',pane).disabled = !redo.length;
      $('[data-cmd="tidy"]',pane).disabled = !rows.some(r => r.manual);
      const filtered = currentList().length>0 && (activeFilter!=="onlyPoints" || !!chron().points.length || !!searchQuery.trim());
      empty.dataset.create = filtered ? "no" : "yes";
      empty.hidden = !!rows.length;
      $("button span",empty).textContent = filtered ? "清除筛选" : "添加第一个时间点";
      $("small",empty).textContent = filtered ? "当前没有符合条件的节点" : "时间点单独保存，也可以只标记一个年份";
      resize();
    }
    function resize() {
      if (pane.hidden) return;
      width = surface.clientWidth;
      height = surface.clientHeight;
      if (!width || !height) return;
      if (autoFit) fit();
      else {
        if (follow) ensureVisible(follow);
        draw();
      }
    }
    function fit() {
      autoFit = true;
      follow = "";
      if (!width || !height) return;
      let lo = Infinity, hi = -Infinity, top = 0, bottom = 0;
      for (const r of rows) {
        lo = Math.min(lo, r.x, r.x+r.dx-WIDTH/2);
        hi = Math.max(hi, r.x, r.x+r.dx+WIDTH/2);
        top = Math.min(top,r.y-HEIGHT/2);
        bottom = Math.max(bottom,r.y+HEIGHT/2);
      }
      zoom = rows.length ? clamp(Math.min((width-42)/(hi-lo), (height-40)/(bottom-top+65)), .0000001, 1) : 1;
      middle = rows.length ? (lo+hi)/2*DAY/UNIT : DAY/2;
      // Keep a lone year or month draggable when returning to the timeline.
      if (rows.length && rows.every(r=>hasPoint(r.o) && r.o.precision==="year")) {
        zoom=Math.min(zoom,zoomLevel("year"));
      } else if (rows.length && rows.every(r=>hasPoint(r.o) && ["year","month"].includes(r.o.precision))) {
        zoom=Math.min(zoom,zoomLevel("month"));
      }
      if (zoom<.68 && rows.length>1) {
        const t1=rows[0].t, t2=rows[rows.length-1].t;
        const margin=Math.min(width*.32,115);
        if(t2>t1) zoom=Math.min(zoom,Math.max(.00000000001,(width-margin*2)/(t2-t1)*DAY/UNIT));
        middle=(t1+t2)/2;
      }
      panY = zoom<.68 ? 0 : -(top+bottom)/2*zoom;
      draw();
    }
    function ensureVisible(id) {
      const r = rows.find(x => x.o.id === id);
      if (!r) return;
      const s = size(), ax = toX(r.t), cx = ax+r.dx*s, cy = axis()+r.y*s;
      const left = Math.min(ax-12,cx-WIDTH*s/2)-14, right = Math.max(ax+12,cx+WIDTH*s/2)+14;
      let shift = left<0 ? left : right>width ? right-width : 0;
      if (right-left>width) shift = cx-width/2;
      middle += shift/unit();
      const pad = HEIGHT*s/2+12;
      if (cy < pad || cy > height-pad) panY += clamp(cy,pad,height-pad)-cy;
      if (Math.abs(r.y*s)+pad+25<=height) panY = clamp(panY,-height/2+25,height/2-25);
    }
    function locate(id, center) {
      const r = rows.find(x => x.o.id === id);
      if (!r) return;
      follow = id;
      autoFit = false;
      if (center) { middle = r.t; zoom = zoomLevel(hasPoint(r.o)?r.o.precision:"day"); panY=0; }
      else if (Math.abs(toX(r.t)-width/2)>width) middle=r.t;
      ensureVisible(id);
      draw();
    }
    function select(id, center) {
      if (id === selectedId && !center) {
        if (!id) return;
        locate(id,false);
        return;
      }
      selectedId = id;
      renderEditor();
      if (id) locate(id, center);
      else { follow = ""; draw(); }
    }
    function zoomAt(next, x, y) {
      const t = toTime(x), prev = size(), offset = y - axis();
      autoFit = false;
      follow = "";
      zoom = clamp(next, .00000000001, 24);
      middle = t - (x-width/2)/unit();
      panY = y - height/2 - offset*size()/prev;
      draw();
    }
    function place(item, target) {
      let t = 720;
      if (target && valid(target.minute)) t = target.minute;
      else if (data.outlines.length) t = data.outlines.reduce((end,o,i) => Math.max(end,time(o,i)),MIN) + DAY;
      item.storyTime = clamp(Math.round(t),MIN,MAX);
      autoFit = false;
    }
    function zoomLevel(period) {
      const c=calendar();
      if (period==="year") return 1/yearDays(c);
      if (period==="month") return numMonths(c)/yearDays(c);
      return 1;
    }
    function goScale(period,t=middle) {
      zoom=zoomLevel(period);middle=t;panY=0;
      autoFit=false;follow="";draw();
    }
    function ticks(y) {
      const c=calendar(),start=toTime(0),end=toTime(width);
      const pixels=DAY*unit(), yd=yearDays(c), count=numMonths(c), md=yd/count;
      let d="",labels="",last=-Infinity;
      function mark(t,big,label) {
        const x=toX(t);
        if (x<0 || x>width) return;
        const h=big?6:2.5;
        d+='M'+x+','+(y-h)+'v'+(h*2);
        if (!big || x<33 || x>width-33 || x-last<68) return;
        const shift = rows.some(r=>r.y>0 && Math.abs(toX(r.t)-x)<32) ? -17 : 23;
        labels+='<text x="'+x+'" y="'+(y+shift)+'">'+esc(label)+'</text>';
        last=x;
      }
      const first=atDate(Math.floor(start),c);
      if (pixels*yd < 240 || (pixels*md<52 && pixels*yd<340)) {
        let step=1;
        while (step*pixels*yd<86) step*=10;
        if (step>=10 && step*pixels*yd/5>=86) step/=5;
        else if (step>=10 && step*pixels*yd/2>=86) step/=2;
        let year= Math.floor(first.y/step)*step;
        for (let n=0;n<400;n++,year+=step) {
          const t=minutesOf({y:year,m:1,d:1},c);
          if(t>end) break;
          const dt=minutesOf({y:year+step,m:1,d:1},c)-t;
          mark(t,true,year+"年");
          for(let j=1;j<4;j++) mark(t+dt*j/4,false);
        }
      } else if (pixels*md<340 && pixels<56) {
        const stride=[1,2,3,4,6,12,24].find(v=>pixels*md*v>=82)||count;
        let a={...first,d:1,minute:0};
        for (let i=0;i<1800;i++) {
          const t=minutesOf(a,c);
          if (t>end) break;
          mark(t,(a.m-1)%stride===0, a.y+"年"+a.m+"月");
          if (++a.m>count){a.m=1;a.y++;}
        }
      } else {
        const step=[30,60,120,180,360,720,DAY,2*DAY,5*DAY,10*DAY,15*DAY,30*DAY,60*DAY,120*DAY].find(v=>v*unit()>=94)||365*DAY;
        const base=Math.floor(start/step)*step;
        for(let n=0;n<2000;n++){
          const t=base+n*step/4;
          if(t>end)break;
          const a=atDate(Math.floor(t),c);
          const label=a.minute ? clock(t) : (a.m+"月"+a.d+"日");
          mark(t,n%4===0,label);
        }
      }
      return '<path class="st-ruler" d="M0,'+y+'H'+width+'"/><path class="st-ticks" d="'+d+'"/>'+labels;
    }
    function paintBubble(r,x,y,s,cls,small) {
      const o=r.o, isPoint=hasPoint(o), tone=toneKey(o);
      const fore=String(o.foreshadow||"").trim();
      const sub=isPoint ? o.notes || "" : fore ? ((o.resolved ? "已回收 · " : "伏笔 · ")+fore) : o.notes || o.chapterName || o.volume || "点击写下剧情";
      const when=stamp(r.t,o);
      const label=o.title || (isPoint ? when : "未命名节点");
      const autoDate=isPoint || valid(o.storyTime) || (drag && drag.kind==="arrow" && drag.preview===r) ? "" : ' class="st-est" title="未指定时间，暂按大纲顺序显示"';
      const tag=isPoint ? "独立时间点" : "大纲 · "+TONE_TYPES[tone];
      const extra=isPoint ? ({year:"仅年份",month:"精确到月",day:"精确到日",minute:"精确到时分"}[o.precision]) : o.chapterName || o.volume || "未分卷";
      const dateOnly=isPoint && !o.title;
      return '<button type="button" data-node="'+esc(o.id)+'" class="st-card '+cls+(small?' compact':'')+(isPoint?' st-mark':'')+'" style="left:'+x+'px;top:'+y+'px;--st-s:'+s+'" title="'+esc(label+(dateOnly?"":" ｜ "+when)+"\n"+String(sub).slice(0,120)+"\n单击编辑 · 拖动排版")+'">'+
        '<span class="st-row"><span class="st-tone"><i></i></span><time'+autoDate+'>'+esc(dateOnly ? "独立时间点" : when)+'</time></span>'+
        '<strong>'+esc(label)+'</strong><span class="st-summary'+(fore?" fore":"")+'">'+esc(String(sub).slice(0,180))+'</span>'+
        '<span class="st-foot"><span>'+esc(tag)+'</span><span>'+esc(extra)+'</span></span></button>';
    }
    function paintArrow(r, x, cx, edge, y, cls, small) {
      const sign = r.y<0 ? -1 : 1;
      const id = esc(r.o.id);
      const end = y + sign * 12;
      const bend = (edge+end)*.5;
      const path = 'M'+cx+','+edge+'C'+cx+','+bend+' '+x+','+bend+' '+x+','+end;
      const triangle = 'M'+(x-5.5)+','+(y+sign*17)+'h11L'+x+','+(y+sign*6)+'Z';
      const title = esc((r.o.title || "未命名节点")+" · "+stamp(r.t,r.o)+" ｜ 左右拖动箭头调整时间");
      return '<g data-arrow="'+id+'" class="st-wire '+cls+'"><title>'+title+'</title>'+
        '<path class="st-link" d="'+path+'"/><path class="st-grip" d="'+path+'"/>'+
        '<circle class="st-base" cx="'+cx+'" cy="'+edge+'" r="3"/>'+
        '<path class="st-head" d="'+triangle+'"/><circle class="st-pin" cx="'+x+'" cy="'+y+'" r="'+(small?3.7:5)+'"/>'+
        '<circle class="st-target" cx="'+x+'" cy="'+(y+sign*7)+'" r="14"/></g>';
    }
    function draw() {
      if (pane.hidden || !width || !height) return;
      positions.clear();
      const s = size(), y = axis(), small = zoom<.68;
      const c=calendar(), focusDate=atDate(Math.round(middle),c);
      const view=zoom*yearDays(c)<Math.min(4,Math.sqrt(numMonths(c)))? "year":zoom<.18?"month":"day";
      const pct=zoom/zoomLevel(view)*100;
      $("#stName").textContent=c.name+(view==="year"?"":" "+focusDate.y+"年")+" ▾";
      $$(".st-scales button",pane).forEach(b=>b.classList.toggle("on",b.dataset.cmd===view));
      $("#stPct").dataset.view=view;
      $("#stPct").textContent = (pct<1 ? "<1" : Math.round(pct))+"%";
      surface.style.backgroundPosition = (toX(0)%22)+"px "+(y%22)+"px";
      let wires = "", bubbles = "", hotWire = "", hotCard = "";
      const hot = drag && drag.row ? drag.row.o.id : selectedId;
      const lanes = [[],[]];
      const overview = new Map();
      if (small) {
        // At small scales, use extra rows first. Only collapse labels once all rows are full.
        const byPriority = rows.slice().sort((a,b) => Number(b.o.id===hot)-Number(a.o.id===hot));
        for (const orig of byPriority) {
          const r = drag && drag.row === orig ? drag.preview : orig;
          const x = toX(r.t), sign = Math.sign(r.y), cx = x+r.dx*s;
          if (Math.max(x,cx)<-60 || Math.min(x,cx)>width+60) continue;
          const snappedX = clamp(cx,85,width-85);
          const occupied = lanes[sign<0?0:1];
          const count = Math.max(1,Math.min(8,Math.floor(((sign<0?y:height-y)-36)/56)));
          const maxY = Math.max(65, (sign<0?y:height-y)-32);
          const preferred = Math.min(autoFit?maxY:Infinity,Math.max(65,Math.abs(r.y*s)));
          let chosen = null;
          for(let n=0;n<count;n++){
            const yy = n && preferred+n*56>maxY ? 65+(n-1)*56 : preferred+n*56;
            if (occupied.every(a => Math.abs(a[0]-snappedX)>=169 || Math.abs(a[1]-yy)>=47)) {
              chosen = yy;
              break;
            }
          }
          if (chosen !== null) {
            occupied.push([snappedX,chosen]);
            overview.set(orig,[snappedX,y+sign*chosen]);
          }
        }
      }
      for (const orig of rows) {
        const r = drag && drag.row === orig ? drag.preview : orig;
        const x = toX(r.t);
        let cx = x+r.dx*s, cy = y+r.y*s, sign = r.y<0 ? -1 : 1;
        let drawScale = s;
        if (Math.max(cx,x)<-140 || Math.min(cx,x)>width+140) continue;
        const on = hot===r.o.id;
        const cls = "st-"+toneKey(r.o)+(on?" picked":"");
        if (small) {
          // At overview scale retain all the time pins, but collapse mutually occluding labels.
          drawScale = .82;
          if (!overview.has(orig)) {
            wires += '<g data-arrow="'+esc(r.o.id)+'" class="st-wire '+cls+'"><title>'+esc(stamp(r.t,r.o)+" "+r.o.title)+'</title><circle class="st-pin" cx="'+x+'" cy="'+y+'" r="4"/><circle class="st-target" cx="'+x+'" cy="'+y+'" r="9"/></g>';
            continue;
          }
          [cx,cy] = overview.get(orig);
        }
        const edge = cy-sign*(small ? 25 : HEIGHT/2)*drawScale;
        positions.set(orig,{cx,cy});
        const line = paintArrow(r,x,cx,edge,y,cls,small);
        const card = paintBubble(r,cx,cy,drawScale,cls,small);
        if (on) { hotWire = line; hotCard = card; }
        else { wires += line; bubbles += card; }
      }
      svg.innerHTML = ticks(y)+wires+hotWire;
      cards.innerHTML = bubbles+hotCard;
      hint.hidden = !(drag && drag.moved && drag.row);
      if (!hint.hidden) {
        hint.textContent = drag.kind==="arrow" ? stamp(drag.preview.t,drag.row.o) : "仅调整气泡位置";
        hint.style.left = clamp(drag.p.x,74,width-74)+"px";
        hint.style.top = clamp(drag.p.y-46,6,height-35)+"px";
      }
      drawOverview();
    }
    function drawOverview() {
      const ov = $("#stOverview", pane), cvs = $("#stOverviewCvs", pane);
      if (!ov || !cvs || pane.hidden) return;
      const w = ov.clientWidth || width || 600, h = ov.clientHeight || 26;
      if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
      const c2 = cvs.getContext("2d");
      c2.clearRect(0, 0, w, h);
      if (!rows.length) return;
      let minT = rows[0].t, maxT = rows[0].t;
      for (const r of rows) { if (r.t < minT) minT = r.t; if (r.t > maxT) maxT = r.t; }
      const span = Math.max(DAY, maxT - minT);
      minT -= span * 0.08; maxT += span * 0.08;
      const fullSpan = Math.max(1, maxT - minT);
      c2.strokeStyle = "rgba(150,150,150,0.28)";
      c2.lineWidth = 1;
      c2.beginPath(); c2.moveTo(0, h / 2); c2.lineTo(w, h / 2); c2.stroke();
      for (const r of rows) {
        const px = ((r.t - minT) / fullSpan) * w;
        c2.fillStyle = hasPoint(r.o) ? "#7aa2f7" : (r.o.tone === "knife" ? "#ef7d6a" : (r.o.tone === "sugar" ? "#ff8fa3" : "#d99b52"));
        c2.beginPath(); c2.arc(px, h / 2, r.o.id === selectedId ? 3.5 : 2.3, 0, Math.PI * 2); c2.fill();
      }
      const vt0 = toTime(0), vt1 = toTime(width);
      const vx0 = clamp(((vt0 - minT) / fullSpan) * w, 0, w);
      const vx1 = clamp(((vt1 - minT) / fullSpan) * w, 0, w);
      const vw = Math.max(12, vx1 - vx0);
      c2.fillStyle = "rgba(217, 119, 87, 0.16)";
      c2.fillRect(vx0, 2, vw, h - 4);
      c2.strokeStyle = "#d97757";
      c2.lineWidth = 1.5;
      c2.strokeRect(vx0, 2, vw, h - 4);
    }
    (function bindOverview() {
      const ov = $("#stOverview", pane);
      if (!ov) return;
      let draggingOv = false;
      function scrub(e) {
        if (!rows.length) return;
        let minT = rows[0].t, maxT = rows[0].t;
        for (const r of rows) { if (r.t < minT) minT = r.t; if (r.t > maxT) maxT = r.t; }
        const span = Math.max(DAY, maxT - minT);
        minT -= span * 0.08; maxT += span * 0.08;
        const rect = ov.getBoundingClientRect();
        const frac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        autoFit = false; follow = "";
        middle = minT + frac * (maxT - minT);
        schedule();
      }
      ov.addEventListener("pointerdown", e => { if (e.button !== 0) return; draggingOv = true; ov.setPointerCapture(e.pointerId); scrub(e); });
      ov.addEventListener("pointermove", e => { if (draggingOv) scrub(e); });
      ov.addEventListener("pointerup", () => { draggingOv = false; });
    })();
    function schedule() {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
    }
    // WebView2's UI zoom also affects clientX/clientY. Convert once before all hit testing.
    function point(e) {
      const rect = surface.getBoundingClientRect();
      return { x:(e.clientX-rect.left)*width/rect.width, y:(e.clientY-rect.top)*height/rect.height };
    }
    surface.addEventListener("wheel",e => {
      e.preventDefault();
      e.stopPropagation();
      if (drag) return;
      const p = point(e);
      if (e.shiftKey || Math.abs(e.deltaX)>Math.abs(e.deltaY)) {
        follow = ""; autoFit = false;
        middle += (e.deltaX || e.deltaY) / unit();
        schedule();
      } else {
        const delta = e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?height:1);
        zoomAt(zoom*Math.exp(-clamp(delta,-160,160)*.00165),p.x,p.y);
      }
    }, { passive:false });
    surface.addEventListener("pointerdown",e => {
      if (drag || e.button!==0 || e.target.closest("[data-cmd]")) return;
      const card = e.target.closest("[data-node]"), arrow = e.target.closest("[data-arrow]");
      const id = card ? card.dataset.node : arrow ? arrow.dataset.arrow : "";
      const row = id && rows.find(r => r.o.id===id);
      const kind = !row ? "pan" : card ? "card" : "arrow";
      const p = point(e);
      lastBlank = blankPress;
      blankPress = !row;
      const pos = positions.get(row);
      const compact = pos && zoom < .68;
      const dx0 = compact ? (pos.cx - toX(row.t))/size() : row && row.dx;
      const y0 = compact ? (pos.cy - axis())/size() : row && row.y;
      drag = { kind, row, dx0, y0, preview:row && {...row}, p, start:p, id:e.pointerId, moved:false, middle, panY, prevFit:autoFit, prevFollow:follow };
      surface.setPointerCapture(e.pointerId);
      e.preventDefault();
      surface.focus({preventScroll:true});
    });
    surface.addEventListener("pointermove",e => {
      if (!drag || drag.id!==e.pointerId) return;
      const d = drag, p = point(e);
      const dx = p.x-d.start.x, dy = p.y-d.start.y;
      if (!d.moved && (d.kind==="arrow" ? Math.abs(dx) : Math.hypot(dx,dy))<3) return;
      d.moved = true;
      d.p = p;
      autoFit = false; follow = "";
      surface.dataset.drag = d.kind;
      if (!d.row) {
        middle = d.middle-dx/unit();
        panY = d.panY+dy;
      } else if (d.kind==="arrow") {
        const candidate=d.row.t+dx/unit();
        const t=hasPoint(d.row.o)?snapMark(d.row.o,candidate,e.shiftKey):clamp(snapped(candidate,e.shiftKey),MIN,MAX);
        d.preview.t = t;
        // Keep the bubble fixed as the arrow moves, even when time snaps to a tick.
        d.preview.dx = d.dx0+(d.row.t-t)*unit()/size();
        d.preview.y = d.y0;
      } else {
        const ny = d.y0+dy/size();
        d.preview.dx = d.dx0+dx/size();
        d.preview.y = (ny<0?-1:1)*Math.max(HEIGHT/2+42,Math.abs(ny));
      }
      schedule();
    });
    function finish(e,cancel) {
      if (!drag || (e && drag.id!==e.pointerId)) return;
      const d = drag;
      drag = null;
      delete surface.dataset.drag;
      if (surface.hasPointerCapture(d.id)) surface.releasePointerCapture(d.id);
      if (cancel) {
        middle = d.middle; panY = d.panY;
        autoFit = d.prevFit; follow = d.prevFollow;
      } else if (d.moved && d.row) {
        const o = d.row.o, r = d.preview;
        if (d.kind !== "arrow" || r.t!==d.row.t) {
          commit([[o,[d.kind==="arrow" ? r.t : state(o)[0],r.dx,r.y,state(o)[3]]]]);
        }
      } else if (!d.moved && d.row) {
        select(d.row.o.id, zoom<.68);
      }
      draw();
    }
    surface.addEventListener("pointerup", e => finish(e,false));
    surface.addEventListener("lostpointercapture",e => finish(e,true));
    surface.addEventListener("pointercancel",e => finish(e,true));
    window.addEventListener("blur", () => finish(null,true));
    document.addEventListener("keydown",e => {
      if (e.key==="Escape" && drag) {
        e.stopPropagation(); e.preventDefault(); finish(null,true);
      }
    },true);
    surface.addEventListener("dblclick",e => {
      if (!blankPress || !lastBlank || e.target.closest("[data-node],[data-arrow],[data-cmd]")) return;
      // Pointer capture retargets clicks to the canvas. Inspect the actual hit as well.
      const hit = document.elementFromPoint(e.clientX,e.clientY);
      if (hit && hit.closest("[data-node],[data-arrow],[data-cmd]")) return;
      e.preventDefault();
      createItem({minute:snapped(toTime(point(e).x),e.shiftKey)});
    });
    surface.addEventListener("click",e => {
      const b = e.target.closest("[data-node]");
      if (b && !e.detail) select(b.dataset.node,false);
    });
    /* 右键菜单：空白处按右键位置的时间新建节点；节点上可编辑或删除 */
    surface.addEventListener("contextmenu", e => {
      e.preventDefault();
      e.stopPropagation();
      if (drag) finish(null, true);
      const card = e.target.closest("[data-node]");
      const arrow = card ? null : e.target.closest("[data-arrow]");
      const id = card ? card.dataset.node : arrow ? arrow.dataset.arrow : "";
      const row = id ? rows.find(x => x.o.id === id) : null;
      const minute = snapped(toTime(point(e).x), e.shiftKey);
      const items = [];
      if (row) {
        const o = row.o;
        items.push({ id: "edit", label: hasPoint(o) ? "编辑这个时间点" : "编辑这个大纲节点", act: () => select(o.id, false) });
        items.push({ sep: true });
        items.push({
          id: "del", label: hasPoint(o) ? "删除这个时间点…" : "删除这个大纲节点…", danger: true,
          act: () => {
            const work = data;
            askConfirm(hasPoint(o) ? "删除这个独立时间点？" : "删除这个大纲节点？",
              hasPoint(o) ? "将移入设定回收站，不影响任何大纲或章节。" : "时间线和大纲共用此节点，删除后两处都会移除，可在设定回收站恢复。")
              .then(ok => {
                if (!ok || data !== work) return;
                if (hasPoint(o)) {
                  pushTrashRecord("story-mark", o, []);
                  chron().points = chron().points.filter(p => p !== o);
                } else {
                  pushTrashRecord("outline", o, []);
                  data.outlines = data.outlines.filter(x => x !== o);
                }
                if (selectedId === o.id) selectedId = "";
                undo = []; redo = []; follow = "";
                renderList(false); renderEditor(); persistSoon();
                flashStatus("已移入设定回收站", "ok");
              });
          }
        });
      } else {
        items.push({ id: "new-point", label: "在此新建时间点", act: () => newPoint({ minute }) });
        items.push({ id: "new-outline", label: "在此新建大纲节点", act: () => createItem({ outline: true, minute }) });
        items.push({ sep: true });
        items.push({ id: "calendar", label: "纪年设置…", act: openCalendar });
      }
      openMenu(items, { x: e.clientX, y: e.clientY });
    });
    pane.addEventListener("click",e => {
      const b = e.target.closest("[data-cmd]");
      if (!b || drag) return;
      switch (b.dataset.cmd) {
        case "first":
          if (empty.dataset.create==="yes") createItem();
          else {
            activeFilter = "all"; searchQuery = ""; $("#loreSearch").value="";
            renderList(false); fit();
          }
          break;
        case "calendar": openCalendar();break;
        case "year": case "month": case "day": {
          const current=rows.find(r=>r.o.id===selectedId);
          goScale(b.dataset.cmd,current?current.t:middle);break;
        }
        case "newPoint": newPoint(); break;
        case "newOutline": createItem({ outline: true }); break;
        case "undo": replay(false); break;
        case "redo": replay(true); break;
        case "tidy":
          commit(rows.filter(r => r.manual).map(r => [r.o,[state(r.o)[0],undefined,undefined,state(r.o)[3]]]));
          fit(); break;
        case "fit": fit(); break;
        case "one": goScale($("#stPct").dataset.view); break;
        case "minus": zoomAt(zoom/1.25,width/2,axis()); break;
        case "plus": zoomAt(zoom*1.25,width/2,axis()); break;
      }
    });
    picker.addEventListener("change", () => {
      const id = picker.value;
      picker.value = "";
      if (id) select(id,true);
    });
    function syncEditor() {
      const mk=chron().points.find(o=>o.id===selectedId);
      if (mk) {syncPoint(mk);return;}
      const input = $("#stDay"), field = $("#stClock");
      if (!input || !field) return;
      const idx = data.outlines.findIndex(o => o.id===selectedId);
      if (idx<0) return;
      const o = data.outlines[idx], t = time(o,idx);
      input.value = day(t);
      $("#stOutlineDate").textContent=stamp(t,o);
      field.value = clock(t);
      $("#stAuto").textContent = valid(o.storyTime) ? "按大纲顺序" : "随大纲顺序";
      $("#stAuto").disabled = !valid(o.storyTime);
    }
    function editor(o,form) {
      const header = $(".lf-head",form);
      $("h3",header).textContent = "时间线节点";
      const block = document.createElement("div");
      block.className = "st-fields";
      block.innerHTML = `<div class="lf-grid">
        <div class="lf-field"><label for="stDay">故事日（第几天）</label><input id="stDay" type="number" min="-999999" max="999999" step="1" required></div>
        <div class="lf-field"><label for="stClock">时刻</label><input id="stClock" type="time" step="60" required></div>
        </div><div class="st-auto"><span>第 1 天之前可填 0 或负数</span><button id="stAuto" type="button" title="取消固定时间，按大纲顺序排布">按大纲顺序</button></div>`;
      block.insertAdjacentHTML("beforeend",'<div id="stOutlineDate" class="st-outline-date"></div>');
      header.after(block);
      syncEditor();
      function changeTime() {
        const field = $("#stClock"), input = $("#stDay");
        if (!field || !input) return;
        if (!input.validity.valid || !field.validity.valid || !field.value) {
          syncEditor();
          flashStatus("请填写整数天数和有效时刻", "warn");
          return;
        }
        const [h,m] = field.value.split(":").map(Number);
        const t = (Number(input.value)-1)*DAY+h*60+m;
        if (!valid(t)) { syncEditor(); return; }
        commit([[o,[t,o.bubbleX,o.bubbleY]]]);
        locate(o.id,false);
      }
      for (const field of [$("#stDay"),$("#stClock")]) {
        field.addEventListener("change",changeTime);
        field.addEventListener("keydown",e => { if (e.key==="Enter") field.blur(); });
      }
      $("#stAuto").addEventListener("click",() => {
        commit([[o,[undefined,o.bubbleX,o.bubbleY]]]);
        locate(o.id,false);
      });
    }
    const dialog = document.createElement("div");
    dialog.id = "stCalendar";
    dialog.className = "modal";
    dialog.hidden=true;
    dialog.innerHTML=`<form id="stCalForm" class="modalbox st-cal" aria-label="纪年设置" novalidate>
      <div class="lf-head"><div><div class="lore-kicker">当前作品 · 时间线</div><h3>纪年设置</h3></div>
        <button type="button" class="lf-close" id="stCalClose" aria-label="关闭纪年设置">✕</button></div>
      <div class="lf-field"><label for="stEra">纪年名称</label><input id="stEra" maxlength="24" placeholder="甲龙历、星海纪元、公元…" required></div>
      <div class="lf-field"><label for="stRule">每月天数</label>
        <select id="stRule"><option value="solar">常用月份 · 按公历规则计算闰年</option><option value="fixed">每月等长 · 自定月数和天数</option><option value="custom">逐月指定天数 · 每年相同</option></select>
      </div>
      <div id="stFixed" class="lf-grid" hidden>
        <div class="lf-field"><label for="stCountMonths">每年几个月</label><input id="stCountMonths" type="number" min="1" max="24"></div>
        <div class="lf-field"><label for="stMonthDays">每月多少天</label><input id="stMonthDays" type="number" min="1" max="366"></div>
      </div>
      <div id="stCustom" class="lf-field" hidden><label for="stLengths">按顺序填写每月天数，用逗号分隔（最多 24 个月）</label><input id="stLengths" maxlength="120" placeholder="30, 29, 30, 29, …"></div>
      <div><div class="st-date-label">故事第 1 天对应的日期</div>
        <div class="st-ymd">
          <label><input type="number" id="stOriginY" step="1" min="-999999" max="999999">年</label>
          <label><input type="number" id="stOriginM" min="1" max="24">月</label>
          <label><input type="number" id="stOriginD" min="1" max="366">日</label>
        </div>
      </div>
      <div class="st-preview"><span>故事起点</span><b id="stCalPreview"></b></div>
      <p class="st-note">只应用于当前作品。修改起点时，大纲仍按故事日换算，独立时间点保留填写的年月日。</p>
      <div class="modalfoot"><button class="btn ghost" id="stCalCancel" type="button">取消</button><button class="btn accent" id="stCalSave" type="submit">保存纪年</button></div>
    </form>`;
    document.body.appendChild(dialog);
    function calPreview() {
      const rule=$("#stRule").value;
      $("#stFixed").hidden=rule!=="fixed";
      $("#stCustom").hidden=rule!=="custom";
      const name=$("#stEra").value.trim();
      const origin={y:$("#stOriginY").valueAsNumber,m:$("#stOriginM").valueAsNumber,d:$("#stOriginD").valueAsNumber};
      let months=null,error="";
      if (rule==="fixed") {
        const n=$("#stCountMonths").valueAsNumber,days=$("#stMonthDays").valueAsNumber;
        if (!Number.isInteger(n)||n<1||n>24) error="每年的月份数应为 1 到 24。";
        else months=Array(n).fill(days);
      } else if (rule==="custom") {
        months=$("#stLengths").value.trim().split(/[，,、\s]+/).map(Number);
      }
      const c={name,origin,months};
      if (!name) error="请填写纪年名称。";
      else if (months && (!months.length || months.length>24 || months.some(n=>!Number.isInteger(n)||n<1||n>366)))
        error="可设 1 至 24 个月，每月 1 至 366 天。";
      if (!error && !validDate(origin,c)) error="起始日期无效，请检查年、月、日。";
      if (!error) {
        const bad=chron().points.find(o=>!validDate(o.at,c));
        if (bad) error="新历法中没有 "+dateText(bad,0)+"，请先调整这条记录或修改月长。";
      }
      $("#stCalPreview").textContent=error || labelDate(origin,"day",c);
      $(".st-preview",dialog).classList.toggle("st-invalid",!!error);
      $("#stCalSave").disabled=!!error;
      return error ? null : c;
    }
    function openCalendar() {
      const c=calendar(), a=c.origin;
      $("#stEra").value=c.name;
      $("#stRule").value=!c.months ? "solar" : c.months.every(x=>x===c.months[0]) ? "fixed":"custom";
      $("#stOriginY").value=a.y; $("#stOriginM").value=a.m; $("#stOriginD").value=a.d;
      $("#stCountMonths").value=numMonths(c);
      $("#stMonthDays").value=c.months?c.months[0]:30;
      $("#stLengths").value=(c.months||GREGORIAN).join(", ");
      dialog.hidden=false;
      calPreview();
      $("#stEra").focus(); $("#stEra").select();
    }
    $("#stCalForm").addEventListener("input",calPreview);
    $("#stCalForm").addEventListener("change",calPreview);
    $("#stCalCancel").onclick=$("#stCalClose").onclick=()=>{dialog.hidden=true;};
    dialog.addEventListener("click",e=>{ if (e.target===dialog) dialog.hidden=true; });
    $("#stCalForm").addEventListener("submit", e=>{
      e.preventDefault();
      const c=calPreview();
      if (!c) return;
      chron().calendar=c; chron().customized=true; data.updated=nowStr();
      dialog.hidden=true;
      undo=[];redo=[];follow="";autoFit=true;
      renderList(false); renderEditor(); persistSoon();
      flashStatus("已应用当前作品的纪年设置","ok");
    });
    function newPoint(where) {
      const marks=chron().points;
      let t,precision="day";
      if (where && valid(where.minute)) {
        t=where.minute;
        const scale=$("#stPct").dataset.view;
        precision=scale==="year" || scale==="month" ? scale : zoom>1.7 ? "minute" : "day";
      } else if (marks.length) {
        const prev=marks[marks.length-1];
        precision=prev.precision;
        const at={...prev.at};
        if (precision==="year") { at.y++;t=minutesOf(at,calendar()); }
        else if (precision==="month") {
          if (++at.m>numMonths(calendar())) {at.m=1; at.y++;}
          t=minutesOf(at,calendar());
        } else t=time(prev,0)+(precision==="minute"?60:DAY);
      } else {
        t=0;
        if (!autoFit && $("#stPct").dataset.view==="year") precision="year";
        else if (!autoFit && $("#stPct").dataset.view==="month") precision="month";
      }
      const at=normalizeAt(atDate(bound(t),calendar()),precision);
      const item={id:uid("mark"),kind:"story-mark",title:"",notes:"",tone:"jade",precision,at,updated:nowStr()};
      marks.push(item);
      if (activeFilter!=="onlyPoints") activeFilter="all";
      searchQuery=""; $("#loreSearch").value="";
      selectedId=item.id;
      data.updated=nowStr();
      renderList(false);renderEditor();persistSoon();locate(item.id,false);
      $("#lfTitle").focus();
    }
    const palette = {jade:"青碧",setup:"静蓝",sugar:"桃粉",twist:"紫藤",hype:"琥珀",knife:"朱红"};
    function pointEditor(o,form) {
      form.innerHTML=`
        <div class="lf-head"><div><div class="lore-kicker">时间线 · 独立记录</div><h3>独立时间点</h3></div>
        <button class="lf-close" type="button" id="btnLoreCloseEditor" title="收起详情">✕</button></div>
        <div class="lf-field"><label for="lfTitle">事件名称（可留空）</label>
          <input id="lfTitle" placeholder="留空时仅标记日期" value="${esc(o.title||"")}"></div>
        <div class="st-fields">
          <div class="st-precision"><button id="stEditCal" title="修改当前作品的纪年设置">${esc(calendar().name)} ▾</button>
          <select id="stPrecision" aria-label="记录精度"><option value="year">仅年份</option><option value="month">年、月</option><option value="day">年、月、日</option><option value="minute">精确到时分</option></select></div>
          <div class="st-ymd" id="stDateParts">
            <label><input id="stYear" aria-label="年份" type="number" step="1" min="-999999" max="999999" required>年</label>
            <label id="stMfield"><input id="stMonth" aria-label="月份" type="number" min="1" required>月</label>
            <label id="stDfield"><input id="stDate" aria-label="日期" type="number" min="1" required>日</label>
          </div>
          <div class="lf-field" id="stClockBox"><input id="stClock" aria-label="时分" type="time" step="60"></div>
          <div class="st-auto"><span id="stPretty"></span><button id="stLocate" title="定位此时间点">定位</button></div>
        </div>
        <div class="st-colors"><span>标记颜色</span>${Object.entries(palette).map(([key,label])=>'<button class="st-'+key+'" data-tint="'+key+'" title="'+label+'" aria-label="'+label+'" aria-pressed="'+(key===o.tone)+'"></button>').join("")}</div>
        <div class="lf-field"><label for="lfNotes">事件备注</label><textarea id="lfNotes" placeholder="可以只标年份，也可以写下这一天发生的事。">${esc(o.notes||"")}</textarea></div>
        <div class="lf-foot"><span class="st-note">只在时间线中显示</span><button class="btn ghost danger" id="btnLoreDel">删除时间点</button></div>`;
      $("#loreEditorCol").scrollTop=0;
      $("#btnLoreCloseEditor").onclick=()=>{selectedId="";renderList(false);renderEditor();};
      $("#stEditCal").onclick=openCalendar;
      $("#stLocate").onclick=()=>locate(o.id,true);
      $("#btnLoreDel").onclick=()=>{
        const work=data;
        askConfirm("删除这个独立时间点？","将移入设定回收站，不影响任何大纲或章节。").then(ok=>{
          if (!ok || data!==work) return;
          pushTrashRecord("story-mark",o,[]);
          chron().points=chron().points.filter(p=>p!==o); selectedId=""; undo=[];redo=[];
          renderList(false);renderEditor();persistSoon();flashStatus("已移入设定回收站","ok");
        });
      };
      for (const [id,k] of [["#lfTitle","title"],["#lfNotes","notes"]]) {
        $(id).addEventListener("input",e=>{o[k]=e.target.value;o.updated=data.updated=nowStr();renderList(false);persistSoon();});
      }
      $$("[data-tint]",form).forEach(btn=>btn.onclick=()=>{
        o.tone=btn.dataset.tint;
        $$("[data-tint]",form).forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));
        o.updated=data.updated=nowStr();renderList(false);persistSoon();
      });
      syncPoint(o);
      function updatePointDate(e) {
        const c=calendar(), precision=$("#stPrecision").value;
        const a=normalizeAt({
          y:$("#stYear").valueAsNumber,m:$("#stMonth").valueAsNumber,d:$("#stDate").valueAsNumber,
          minute:$("#stClock").valueAsNumber/60000
        },precision);
        if (!validDate(a,c)||!Number.isInteger(a.minute)||a.minute<0||a.minute>=DAY) {
          // Allow changing from e.g. January 31 to February without getting stuck on day 31.
          if (["stYear","stMonth"].includes(e.target.id) && validDate({...a,d:1},c) && a.d>monthLen(a.y,a.m,c)) {
            a.d=monthLen(a.y,a.m,c);
            flashStatus("已调整到所选月份的最后一天","warn");
          } else {
            syncPoint(o);flashStatus("该日期无效，已保留原时间","warn");return;
          }
        }
        const t=minutesOf(a,c);
        commit([[o,[t,o.bubbleX,o.bubbleY,precision]]]);
        if (e.target.id==="stPrecision") goScale(precision,t);
        locate(o.id,false);
      }
      for(const id of ["#stYear","#stMonth","#stDate","#stPrecision","#stClock"]) {
        $(id).addEventListener("change",updatePointDate);
        $(id).addEventListener("keydown",e=>{if(e.key==="Enter") e.target.blur();});
      }
    }
    function syncPoint(o) {
      if (!$("#stPrecision")) return;
      const a=o.at, prec=o.precision;
      $("#stPrecision").value=prec;
      $("#stYear").value=a.y;
      $("#stMonth").value=a.m;
      $("#stMonth").max=numMonths(calendar());
      $("#stDate").value=a.d;
      $("#stDate").max=monthLen(a.y,a.m,calendar());
      $("#stClock").value=clock(a.minute);
      $("#stMfield").hidden=prec==="year";
      $("#stDfield").hidden=prec==="year" || prec==="month";
      $("#stClockBox").hidden=prec!=="minute";
      $("#stPretty").textContent=dateText(o,0);
    }

    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(surface);
    else window.addEventListener("resize",resize);
    return { show, render, editor, locate, place, openCalendar, pointEditor, newPoint };
  }
