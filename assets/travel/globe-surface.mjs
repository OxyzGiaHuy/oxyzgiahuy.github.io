// Texture: NASA Scientific Visualization Studio, Blue Marble (SVS 2915).
const vertex = `
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragment = `
precision highp float;
uniform sampler2D earth;
uniform vec2 center;
uniform float radius;
uniform mat3 orientation;
const float pi = 3.14159265359;
void main() {
  vec2 p = (gl_FragCoord.xy - center) / radius;
  float distanceFromCenter = length(p);
  float glow = exp(-max(0.0, distanceFromCenter - 1.0) * 42.0);
  if (distanceFromCenter > 1.0) {
    gl_FragColor = vec4(0.38, 0.73, 1.0, glow * 0.26);
    return;
  }
  vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - dot(p,p))));
  vec3 mapped = orientation * normal;
  vec2 uv = vec2(atan(mapped.y, mapped.x) / (2.0 * pi) + 0.5,
                 0.5 - asin(clamp(mapped.z, -1.0, 1.0)) / pi);
  // Across the antimeridian, implicit LOD can sample both ends of the map at once.
  float seamDistance = min(uv.x, 1.0 - uv.x);
  vec3 color = texture2D(earth, uv, seamDistance < 0.02 ? -12.0 : 0.0).rgb;
  // The ocean in this NASA mosaic is a uniform indigo. Tint that dark blue
  // toward daylight water while retaining coastal details and land cover.
  float ocean = smoothstep(0.025, 0.11, color.b - max(color.r,color.g))
              * (1.0 - smoothstep(0.14, 0.4, max(color.r,color.g)));
  vec3 day = pow(color, vec3(0.78));
  day += ocean * vec3(0.035, 0.236, 0.205);
  float sun = max(0.0, dot(normal, normalize(vec3(-0.29, 0.34, 0.89))));
  float limb = pow(1.0 - normal.z, 2.9);
  vec3 lit = day * (0.91 + 0.12 * sun);
  // A broad wash of reflected sky gives the otherwise uniform water depth.
  lit += ocean * pow(sun, 4.0) * vec3(0.035, 0.11, 0.12);
  lit = mix(lit, vec3(0.59, 0.81, 0.91), 0.031 + 0.23 * limb);
  gl_FragColor = vec4(lit, 1.0);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function unitVector([longitude, latitude]) {
  const lon = longitude * Math.PI / 180, lat = latitude * Math.PI / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

export async function loadSurface(canvas, url, repaint) {
  const gl = canvas.getContext('webgl', {alpha:true, premultipliedAlpha:false});
  if (!gl) return null;
  const image = new Image();
  image.src = url;
  await image.decode();
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, 'position');
  const uniforms = Object.fromEntries(['earth','center','radius','orientation'].map(key => [key, gl.getUniformLocation(program,key)]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1i(uniforms.earth, 0);
  canvas.addEventListener('webglcontextlost', repaint);
  return (projection, x, y, r, w, h, density) => {
    if (gl.isContextLost()) return false;
    const width = Math.round(w*density), height = Math.round(h*density);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const basis = [[x+r,y], [x,y-r], [x,y]].flatMap(pixel => unitVector(projection.invert(pixel)));
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniforms.center, x*density, height-y*density);
    gl.uniform1f(uniforms.radius, r*density);
    gl.uniformMatrix3fv(uniforms.orientation, false, basis);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  };
}
