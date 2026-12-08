// A single orthographic WebGL pass for the workshop's movable meshes and shared kit pieces.
const vertexSource = `
attribute vec3 aPoint, aNext, aNormal, aNextNormal;
attribute vec2 aUv;
uniform vec3 uAt, uSize;
uniform vec2 uYaw, uFit;
uniform vec4 uView;
uniform float uMix, uShadowPass;
varying vec3 vPoint, vNormal;
varying vec2 vUv;
varying vec3 vShadow;
vec3 rotateY(vec3 p) {
  return vec3(uYaw.x * p.x + uYaw.y * p.z, p.y, -uYaw.y * p.x + uYaw.x * p.z);
}
void main() {
  vec3 p = rotateY(mix(aPoint, aNext, uMix) * uSize / 1024.) + uAt;
  vec2 projected = vec2(.88*p.x - .14*p.z + 10.1, .13*p.x + .64*p.z - p.y + 15.);
  vec2 clip = ((projected - uView.xy) / uView.zw * 2. - 1.) * uFit;
  vShadow = vec3((p.x + .60*p.y + 28.) / 160., (p.z - .40*p.y + 26.) / 116., 1. - (p.y + 1.) / 26.);
  gl_Position = uShadowPass > .5 ? vec4(vShadow*2. - 1., 1.)
    : vec4(clip.x, -clip.y, -dot(p, vec3(.14,.5814,.88))/170., 1.);
  vPoint = p;
  vNormal = rotateY(mix(aNormal, aNextNormal, uMix) / uSize);
  vUv = aUv;
}`;

const fragmentSource = `
precision highp float;
uniform sampler2D uMap, uShadow;
uniform vec3 uColor, uTint;
uniform vec3 uEntryLight, uYardLight;
uniform float uOpacity, uCut, uSurface, uRepeat, uShadowPass;
varying vec3 vPoint, vNormal;
varying vec2 vUv;
varying vec3 vShadow;
float variation(vec2 point) {
  return fract(sin(dot(point, vec2(12.9898, 78.233))) * 1743.274);
}
float occlusion(vec2 offset) {
  vec2 sampled = texture2D(uShadow, vShadow.xy + offset / 1024.).rg;
  return step(sampled.r + sampled.g/255. + .0034, vShadow.z);
}
float lightFalloff(vec3 point, float radius) {
  return max(0., 1. - distance(point, vPoint) / radius);
}
void main() {
  vec3 normal = normalize(vNormal);
  if (!gl_FrontFacing) normal = -normal;
  vec2 worldUv = abs(normal.y) > .6 ? vPoint.xz
    : (abs(normal.x) > .6 ? vec2(vPoint.z, -vPoint.y) : vec2(vPoint.x, -vPoint.y));
  vec2 uv = uRepeat > 0. ? worldUv*uRepeat : vUv;
  vec4 painted = texture2D(uMap, uv);
  if (painted.a < uCut) discard;
  if (uShadowPass > .5) {
    float depth = gl_FragCoord.z * 255.;
    gl_FragColor = vec4(floor(depth) / 255., fract(depth), 0., 1.);
    return;
  }
  if (uSurface == 4.) {
    float soft = 1. - smoothstep(.22,.50,length(vUv - .5));
    gl_FragColor = vec4(uTint, uOpacity*soft);
    return;
  }
  float side = max(0.,dot(normal, normalize(vec3(-.60,1.,.40))));
  float bounce = max(0.,normal.y);
  float sun = side*.77 + bounce*.23;
  float shadow = (occlusion(vec2(-.9,-.9)) + occlusion(vec2(-.9,.9)) +
    occlusion(vec2(.9,-.9)) + occlusion(vec2(.9,.9))) * .25;
  vec3 diffuse = mix(vec3(.58,.67,.76),vec3(1.24,1.14,1.01),sun * (1. - .68*shadow));
  float entry = lightFalloff(uEntryLight, 12.5);
  float yard = lightFalloff(uYardLight, 13.5);
  diffuse += vec3(1.,.63,.29) * (entry*entry*1.75 + yard*yard*.96);
  float grain = variation(floor(vPoint.xz*7.));
  float textureShade = 1.;
  if (uSurface == 1.) textureShade = .96 + grain*.07;
  if (uSurface == 2.) textureShade = .97 + grain*.06 - .14*step(.92,fract(vUv.x*8.));
  if (uSurface == 3.) {
    float patch = variation(floor(vPoint.xz/6.));
    textureShade = .85 + patch*.06 + grain*.09;
  }
  if (uSurface == 5. && painted.r > painted.g * 1.45) painted.rgb = mix(painted.rgb, vec3(.63,.43,.25), .6);
  if (uSurface == 6.) diffuse = max(diffuse, vec3(.89,.94,1.));
  if (uSurface == 7.) diffuse = vec3(1.26,1.13,.89);
  gl_FragColor = vec4(painted.rgb*uColor*uTint*diffuse*textureShade, painted.a*uOpacity);
}`;

function makeProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

function buffer(gl, target, data) {
  const handle = gl.createBuffer();
  gl.bindBuffer(target, handle);
  gl.bufferData(target, data, gl.STATIC_DRAW);
  return handle;
}

function unitGeometry(floorOnly = false) {
  const points = [
    [-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5],
    [-.5, 1, -.5], [.5, 1, -.5], [.5, 1, .5], [-.5, 1, .5]
  ];
  const faces = floorOnly ? [[[3, 2, 1, 0], [0, 1, 0]]] : [
    [[0, 1, 2, 3], [0, -1, 0]], [[7, 6, 5, 4], [0, 1, 0]],
    [[6, 7, 3, 2], [0, 0, 1]], [[4, 5, 1, 0], [0, 0, -1]],
    [[5, 6, 2, 1], [1, 0, 0]], [[7, 4, 0, 3], [-1, 0, 0]]
  ];
  const vertices = [], uv = [], index = [];
  for (const [ids, normal] of faces) {
    const first = vertices.length / 6;
    for (const [i, id] of ids.entries()) {
      vertices.push(...points[id].map(val => val * 1024), ...normal.map(val => val * 16384));
      const u = Number(i === 1 || i === 2);
      uv.push(normal[2] === 1 ? 1 - u : u, Number(i >= 2));
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { vertices: new Int16Array(vertices), uv: new Float32Array(uv), index: new Uint16Array(index) };
}

function materialTexture(gl, image) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

function shadowTarget(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1024, 1024);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Atölye gölge yüzeyi açılamadı.');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {target, texture};
}

const assetsBase = new URL('./assets/workshop-3d/', import.meta.url);
let packageRequest;
const materialFiles = ['asphalt', 'concrete', 'brick', 'roof', 'metal', 'entry-sign'].map(name => `yard-${name}.webp`);

export function loadWorkshopModels() {
  packageRequest ??= (async () => {
    const [manifest, data] = await Promise.all(['models.json', 'models.bin.gz'].map(async (name) => {
      const response = await fetch(new URL(name, assetsBase));
      if (!response.ok) throw new Error(`Atölye geometri dosyası yüklenemedi: ${name}`);
      if (name.endsWith('.json')) return response.json();
      const bytes = await response.arrayBuffer();
      const [first, second] = new Uint8Array(bytes, 0, 2);
      if (first !== 0x1f || second !== 0x8b) return bytes;
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }));
    const maps = new Set([...materialFiles, ...Object.values(manifest).flatMap(model => model.meshes.map(mesh => mesh.map)).filter(Boolean)]);
    const images = await Promise.all([...maps].map(async name => {
      const image = new Image();
      image.src = new URL(name, assetsBase);
      await image.decode();
      return [name, image];
    }));
    return { manifest, data, images };
  })().catch(error => {
    packageRequest = null;
    throw error;
  });
  return packageRequest;
}

function poseOf(clips, pose, time) {
  if (!clips.idle) return [0, 0, 0];
  const action = pose?.action;
  const clip = clips[action === 'climb' ? 'walk' : action] ?? clips.idle;
  const cycle = action === 'walk' || action === 'climb'
    ? (pose.phase % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2)
    : time / 1000 / clip.duration;
  const frame = (cycle - Math.floor(cycle)) * clip.num;
  const index = Math.floor(frame);
  return [clip.start + index, clip.start + (index + 1) % clip.num, frame - index];
}

export function createWorkshopGl(canvas, { manifest, data, images }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = makeProgram(gl);
  const attrs = Object.fromEntries(['aPoint', 'aNext', 'aNormal', 'aNextNormal', 'aUv']
    .map(name => [name, gl.getAttribLocation(program, name)]));
  const unis = Object.fromEntries(['uAt', 'uSize', 'uYaw', 'uView', 'uFit', 'uMix', 'uMap', 'uColor', 'uTint', 'uOpacity', 'uCut', 'uSurface', 'uRepeat',
    'uShadow', 'uShadowPass', 'uEntryLight', 'uYardLight']
    .map(name => [name, gl.getUniformLocation(program, name)]));
  const textures = new Map(images.map(([name, image]) => [name, materialTexture(gl, image)]));
  for (const name of materialFiles.slice(0, -1)) {
    gl.bindTexture(gl.TEXTURE_2D, textures.get(name));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  const white = materialTexture(gl);
  const shadows = shadowTarget(gl);
  let lastShadow = -Infinity;
  const models = new Map();
  for (const [key, { meshes, clips }] of Object.entries(manifest)) {
    models.set(key, {
      clips,
      parts: meshes.map(mesh => ({
        frames: mesh.frames.map(start => buffer(gl, gl.ARRAY_BUFFER, new Int16Array(data, start, mesh.vertexCount * 6))),
        uv: buffer(gl, gl.ARRAY_BUFFER, new Float32Array(data, mesh.uv, mesh.vertexCount * 2)),
        indices: buffer(gl, gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data, mesh.indices, mesh.count)),
        count: mesh.count, color: mesh.color, cut: Math.max(.02, mesh.alphaTest), tex: textures.get(mesh.map) || white
      }))
    });
  }
  for (const key of ['box', 'ground']) {
    const { vertices, uv, index } = unitGeometry(key === 'ground');
    models.set(key, {
      clips: {},
      parts: [{
        frames: [buffer(gl, gl.ARRAY_BUFFER, vertices)], uv: buffer(gl, gl.ARRAY_BUFFER, uv),
        indices: buffer(gl, gl.ELEMENT_ARRAY_BUFFER, index), count: index.length, color: [1, 1, 1], cut: 0, tex: white
      }]
    });
  }

  function attributes(frame, position, normal) {
    gl.bindBuffer(gl.ARRAY_BUFFER, frame);
    gl.vertexAttribPointer(attrs[position], 3, gl.SHORT, false, 12, 0);
    gl.vertexAttribPointer(attrs[normal], 3, gl.SHORT, false, 12, 6);
  }
  function draw(object, time) {
    const model = models.get(object.model);
    if (!model) return;
    const [first, next, mix] = poseOf(model.clips, object.pose, time);
    const yaw = object.yaw ?? 0;
    gl.uniform3fv(unis.uAt, object.at);
    gl.uniform3fv(unis.uSize, object.size);
    gl.uniform2f(unis.uYaw, Math.cos(yaw), Math.sin(yaw));
    gl.uniform3fv(unis.uTint, object.tint ?? [1, 1, 1]);
    gl.uniform1f(unis.uMix, mix);
    gl.uniform1f(unis.uOpacity, object.opacity ?? 1);
    gl.uniform1f(unis.uSurface, object.surface ?? 0);
    gl.uniform1f(unis.uRepeat, object.repeat ?? 0);
    const material = object.material ? textures.get(`yard-${object.material}.webp`) : null;
    for (const part of model.parts) {
      gl.uniform3fv(unis.uColor, part.color);
      gl.uniform1f(unis.uCut, part.cut);
      gl.bindTexture(gl.TEXTURE_2D, material ?? part.tex);
      attributes(part.frames[first], 'aPoint', 'aNormal');
      attributes(part.frames[next], 'aNext', 'aNextNormal');
      gl.bindBuffer(gl.ARRAY_BUFFER, part.uv);
      gl.vertexAttribPointer(attrs.aUv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.indices);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
    }
  }
  return (view, opaque, translucent, time, lights, refreshShadow, animateShadow = false) => {
    const aspect = view[2] / view[3];
    const aspectCanvas = canvas.width / canvas.height;
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.uniform4fv(unis.uView, view);
    gl.uniform2f(unis.uFit, Math.min(1, aspect / aspectCanvas), Math.min(1, aspectCanvas / aspect));
    gl.uniform1i(unis.uMap, 0);
    gl.uniform1i(unis.uShadow, 1);
    gl.uniform3fv(unis.uEntryLight, lights.entry);
    gl.uniform3fv(unis.uYardLight, lights.yard);
    for (const attribute of Object.values(attrs)) gl.enableVertexAttribArray(attribute);
    if (refreshShadow || (animateShadow && time - lastShadow >= 160)) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, white);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadows.target);
      gl.viewport(0, 0, 1024, 1024);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(unis.uShadowPass, 1);
      for (const object of opaque) if (object.size[1] >= .45 && object.model !== 'ground') draw(object, time);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      lastShadow = time;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, shadows.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(.09, .11, .13, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(unis.uShadowPass, 0);
    for (const object of opaque) draw(object, time);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const object of translucent) draw(object, time);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  };
}

