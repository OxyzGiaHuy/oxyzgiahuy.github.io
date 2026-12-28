/* Regional geography from Natural Earth, 1:50m and 1:110m, public domain. */
(() => {
  const root = document.getElementById('travel-atlas');
  if (!root) return;
  const asset = file => new URL(file, base).href;
  const base = document.currentScript.src;
  const cities = [
    { id: 'hanoi', photo: 'cathedral', label: 'Hanoi', point: [105.85, 21.03] },
    { id: 'quynhon', photo: 'riverside', label: 'Quy Nhon', point: [109.22, 13.77] },
    { id: 'saigon', photo: 'vallet-stage', label: 'Ho Chi Minh City', point: [106.63, 10.82] },
    { id: 'denver', photo: 'denver-sign', label: 'Denver', point: [-104.99, 39.74], global: true },
    { id: 'singapore', photo: 'singapore-crossing', label: 'Singapore', point: [103.82, 1.35], global: true },
    { id: 'vietnam', photo: 'riverside', label: 'Vietnam', point: [107.5, 18], global: true }
  ];
  let selected = 'denver';
  const color = { sea: '#162e41', land: '#3d626d', coast: '#7a9c99', vietnam: '#8fa69b' };
  const center = [107.5, 16.0];
  let longitude = -90, latitude = 27, zoom = 1, world = true;
  let drag, paint = () => {};
  document.addEventListener('travel:active', event => {
    if (cities.some(city => city.id === event.detail)) {
      selected = event.detail;
      paint();
    }
  });

  function select(id) {
    selected = id;
    paint();
    document.dispatchEvent(new CustomEvent('travel:select', {detail: id}));
  }

  function makeButton(parent, label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', handler);
    parent.append(button);
    return button;
  }

  async function init() {
    const [geo, map] = await Promise.all([
      import(asset('atlas-geo.mjs')),
      fetch(asset('atlas-map.json')).then(response => {
        if (!response.ok) throw new Error('Atlas map unavailable');
        return response.json();
      })
    ]);
    root.innerHTML = '<canvas tabindex="0" aria-label="World map. Use the arrow keys to rotate the globe."></canvas><div class="atlas-pins"></div><div class="atlas-mode" role="group" aria-label="Map view"></div><div class="atlas-zoom" role="group" aria-label="Map zoom"></div><span class="atlas-hint" hidden>Drag or use arrow keys to rotate</span><small class="atlas-credit">Geography · <a href="https://www.naturalearthdata.com/">Natural Earth</a></small>';
    const canvas = root.querySelector('canvas');
    const context = canvas.getContext('2d');
    const hint = root.querySelector('.atlas-hint');
    const pins = cities.map(({id,label,photo}) => {
      const pin = makeButton(root.querySelector('.atlas-pins'), '', () => id === 'vietnam' ? changeMode(false) : select(id));
      pin.className = 'atlas-pin';
      pin.setAttribute('aria-label','Preview '+label);
      const thumbnail = document.createElement('img');
      thumbnail.className = 'atlas-thumb';
      thumbnail.src = root.dataset.photos + photo + '-sm.webp';
      thumbnail.alt = '';
      const caption = document.createElement('span');
      caption.className = 'atlas-city';
      caption.textContent = label;
      pin.append(thumbnail, caption);
      return pin;
    });
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    function flyTo(target, duration = 850) {
      cancelAnimationFrame(frame);
      const [lon, lat, scale] = target;
      const start = [longitude, latitude, zoom];
      const delta = ((lon - start[0]) % 360 + 540) % 360 - 180;
      if (motion.matches) {
        [longitude, latitude, zoom] = target;
        paint();
        return;
      }
      const began = performance.now();
      function step(now) {
        const progress = Math.min(1, (now - began) / duration);
        const eased = (1 - Math.cos(progress * Math.PI)) / 2;
        longitude = start[0] + delta * eased;
        latitude = start[1] + (lat - start[1]) * eased;
        zoom = start[2] + (scale - start[2]) * eased;
        paint();
        if (progress < 1) frame = requestAnimationFrame(step);
      }
      frame = requestAnimationFrame(step);
    }
    function changeMode(toWorld) {
      cancelAnimationFrame(frame);
      world = toWorld;
      zoom = 1;
      const focus = cities.find(city => city.id === selected);
      [longitude, latitude] = focus.point;
      root.classList.toggle('is-world',world);
      paint();
    }
    document.addEventListener('travel:focus', event => {
      const city = cities.find(candidate => candidate.id === event.detail);
      if (!city) return;
      if (Boolean(city.global) !== world) changeMode(Boolean(city.global));
      if (world) flyTo([...city.point, 1]);
      else paint();
    });
    const modes = [false,true].map(mode => makeButton(root.querySelector('.atlas-mode'), mode?'Globe':'Vietnam', () => changeMode(mode)));
    const region = makeButton(root, 'Asia →', () => {
      flyTo(viewingAsia() ? [-90, 27, 1] : [104, 10, 1]);
    });
    region.className = 'atlas-region';
    const viewingAsia = () => geo.geoDistance([longitude, latitude], [104, 10]) < Math.PI / 2;
    const zooms = [1,-1].map(direction => {
      const button = makeButton(root.querySelector('.atlas-zoom'),direction===1?'+':'−',()=>{
        flyTo([longitude, latitude, Math.max(.8, Math.min(2.3, zoom * (direction===1?1.3:1/1.3)))], 280);
      });
      button.setAttribute('aria-label',direction===1?'Zoom in':'Zoom out');
      return button;
    });
    const regionalGrid = geo.geoGraticule().extent([[88,0],[129,38]]).step([4,4])();
    const globeGrid = geo.geoGraticule().step([30,30])();
    paint = () => {
      const w=root.clientWidth, h=root.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio||1,2);
      const pixelWidth=Math.round(w*dpr), pixelHeight=Math.round(h*dpr);
      if (canvas.width!==pixelWidth || canvas.height!==pixelHeight) {canvas.width=pixelWidth; canvas.height=pixelHeight;}
      context.setTransform(dpr,0,0,dpr,0,0);
      context.clearRect(0,0,w,h);
      const radius = Math.min(w,h) * .44 * zoom;
      const globeX = w * .48, globeY = h * .53;
      const projection = world
        ? geo.geoOrthographic().rotate([-longitude,-latitude,-12]).scale(radius).translate([globeX,globeY])
        : geo.geoMercator().center(center).scale(Math.min(h*3.60,w*4.8)*zoom).translate([w*.465,h*.53]);
      projection.clipExtent([[0,0],[w,h]]);
      const path = geo.geoPath(projection,context);
      function shape(g, fill, stroke, lineWidth=.6) {
        context.beginPath(); path(g);
        if(fill) {context.fillStyle=fill;context.fill();}
        if(stroke){context.strokeStyle=stroke;context.lineWidth=lineWidth;context.stroke();}
      }
      if(world) {
        const sphere = {type: 'Sphere'};
        const sea = context.createRadialGradient(globeX-radius*.4, globeY-radius*.45, radius*.06, globeX, globeY, radius*1.08);
        sea.addColorStop(0, '#365e74');
        sea.addColorStop(.58, '#25485d');
        sea.addColorStop(1, '#101e30');
        context.save();
        context.shadowColor = '#79c9d677';
        context.shadowBlur = 24;
        shape(sphere, sea);
        context.restore();
        shape(map.world, '#8ba99d', '#a4b9ae');
        shape(map.countries.VNM, color.vietnam);
        shape(globeGrid, null, '#c6e8ea16');
        const shade = context.createLinearGradient(globeX-radius*.65, globeY-radius*.65, globeX+radius, globeY+radius);
        shade.addColorStop(0, '#d5f4ff30');
        shade.addColorStop(.48, '#ffffff00');
        shade.addColorStop(1, '#071520bf');
        shape(sphere, shade, '#9bd6e0');
      } else {
        context.fillStyle = color.sea; context.fillRect(0,0,w,h);
        for(const [iso,geometry] of Object.entries(map.countries)) {
          shape(geometry,iso==='VNM'?color.vietnam:color.land,color.coast);
        }
        for(const river of map.rivers)shape(river,null,'#91b2ca',.85);
        shape(regionalGrid,null,'#8099841f',.55);
        const labels = [['LAOS',[103.3,19.2]],['THAILAND',[100.2,15.8]],['CAMBODIA',[104.0,12.5]]];
        context.font='9px Lato, sans-serif';context.textAlign='center';context.fillStyle='#d2e6eb';
        for(const [name,point] of labels){const [x,y]=projection(point);if(x>36&&x<w-36)context.fillText(name,x,y);}
        context.font='italic 12px Georgia, serif';
        context.fillStyle='#a9c8d9';
        const [gx,gy]=projection([108,18.4]);
        context.fillText('Gulf of Tonkin',gx,gy);
        const [sx,sy]=projection([114.4,15.5]);
        if(sx<w-36)context.fillText('East Sea',sx,sy);
      }
      cities.forEach(({id,point,global},i)=>{
        const [x,y]=projection(point);
        const visible=x>2 && x<w-2 && y>0 && y<h && (!world||geo.geoDistance(point,[longitude,latitude])<Math.PI/2);
        const pin = pins[i];
        pin.hidden = !visible || Boolean(global) !== world;
        pin.setAttribute('aria-label', id === 'vietnam' ? 'Open the Vietnam atlas' : 'Preview ' + cities[i].label);
        pin.classList.toggle('label-left', x > w * .67 || id === 'vietnam');
        pin.style.left=x+'px';pin.style.top=y+'px';
        pin.setAttribute('aria-pressed',String(selected === id));
      });
      modes.forEach((b,i)=>b.setAttribute('aria-pressed',String(Boolean(i)===world)));
      zooms[0].disabled=zoom>=2.3;zooms[1].disabled=zoom<=.8;hint.hidden=!world;
      region.hidden = !world;
      region.textContent = viewingAsia() ? 'North America →' : 'Asia →';
      canvas.tabIndex = world ? 0 : -1;
      canvas.setAttribute('aria-hidden', String(!world));
    };
    canvas.addEventListener('pointerdown',e=>{
      if(!world)return;
      cancelAnimationFrame(frame);
      drag = {x: e.clientX, y: e.clientY, time: performance.now(), vx: 0, vy: 0};
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove',e=>{
      if(!drag)return;
      const dx = (drag.x - e.clientX) * .45 / zoom;
      const dy = (e.clientY - drag.y) * .35 / zoom;
      const now = performance.now();
      const elapsed = Math.max(12, now - drag.time);
      longitude += dx;
      latitude = Math.max(-80, Math.min(80, latitude + dy));
      drag = {x: e.clientX, y: e.clientY, time: now, vx: dx / elapsed, vy: dy / elapsed};
      paint();
    });
    canvas.addEventListener('pointerup', () => {
      if (drag && performance.now() - drag.time < 70 && Math.hypot(drag.vx, drag.vy) > .05) {
        flyTo([longitude + drag.vx * 105,
          Math.max(-80, Math.min(80, latitude + drag.vy * 105)), zoom], 320);
      }
      drag = null;
    });
    for (const event of ['pointercancel','lostpointercapture']) canvas.addEventListener(event, () => { drag = null; });
    canvas.addEventListener('keydown', event => {
      if (!world) return;
      const step = {ArrowLeft:[-16,0], ArrowRight:[16,0], ArrowUp:[0,10], ArrowDown:[0,-10]}[event.key];
      if (!step) return;
      event.preventDefault();
      flyTo([longitude + step[0], Math.max(-80, Math.min(80, latitude + step[1])), zoom], 240);
    });
    root.classList.toggle('is-world', world);
    new ResizeObserver(paint).observe(root);
    paint();
  }
  init().catch(()=>{
    root.textContent='Explore Vietnam';
    cities.filter(city => city.id !== 'vietnam').forEach(({id,label})=>makeButton(root,label,()=>select(id)));
  });
})();
