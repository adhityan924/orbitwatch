import * as THREE from './assets/three.module.min.js'

const earthMaps = ['earth_day_4096', 'earth_night_4096', 'earth_bump_roughness_clouds_4096']
const longitude = 23 * Math.PI / 180
const latitude = 27 * Math.PI / 180

const globeShader = {
  vertexShader: `
    varying vec2 disk;
    void main() {
      disk = position.xy / .93;
      gl_Position = vec4(position.xy, 0., 1.);
    }`,
  fragmentShader: `
    varying vec2 disk;
    uniform vec2 center;
    uniform sampler2D dayMap, nightMap, surfaceMap;

    void main() {
      float r = length(disk);
      float edge = 1. - smoothstep(1. - fwidth(r), 1., r);
      vec3 n = vec3(disk, sqrt(max(0., 1. - r*r)));
      vec3 sun = normalize(vec3(-.85, .56, .24));
      float incidence = dot(n, sun);
      float lit = smoothstep(-.16, .28, incidence);
      float limb = smoothstep(-.65, .45, incidence);

      float c = cos(center.y), s = sin(center.y);
      vec2 yz = mat2(c, -s, s, c) * n.yz;
      vec2 coord = vec2((atan(n.x, yz.y) + center.x) * .15915494,
                        asin(clamp(yz.x, -1., 1.)) * .31830989) + .5;
      vec3 surface = texture2D(surfaceMap, coord).rgb;
      float ocean = 1. - smoothstep(.03, .9, surface.g);
      float clouds = smoothstep(.15, .88, surface.b);
      float shadow = texture2D(surfaceMap, coord + vec2(-.0012, .0014)).b;
      vec3 daylight = texture2D(dayMap, coord).rgb;
      daylight *= mix(vec3(1.04, 1.03, .98), vec3(.53, 1.05, 1.27), ocean);
      float spec = max(dot(n, normalize(sun + vec3(0., 0., 1.))), 0.);
      daylight += ocean * (pow(spec, 52.) * .30 + pow(spec, 9.) * .11);
      daylight *= 1. - .40 * shadow;
      daylight = mix(daylight, vec3(1.12, 1.16, 1.22), clouds);
      daylight *= .45 + .68 * sqrt(max(incidence, 0.));

      vec3 night = texture2D(nightMap, coord).rgb;
      vec3 lights = max(night - vec3(.052, .055, .10), 0.) * vec3(2.35, 1.75, 1.2);
      night = vec3(.012, .026, .067) + night * .42 + lights * (1. - clouds * .72);
      night += clouds * vec3(.028, .048, .081);

      vec3 color = mix(night, daylight, lit);
      float haze = exp(-3.9 * n.z);
      color += vec3(.1, .39, .92) * haze * (.32 + limb);
      color += vec3(.64, .86, 1.) * exp(-13. * n.z) * limb;
      float glow = exp(-56. * max(r - 1., 0.)) * (.22 + .64 * limb);
      vec3 sky = vec3(.12, .50, 1.) + .44 * limb * pow(glow, 4.);
      gl_FragColor = vec4(mix(sky, color, edge), mix(glow, 1., edge));
    }`
}

function rockGeometry() {
  const shape = new THREE.SphereGeometry(1, 176, 112)
  const points = shape.attributes.position
  const v = new THREE.Vector3()
  const craters = [
    [-.24, .28, .93, .29], [.42, -.35, .84, .21], [-.58, -.44, .69, .15],
    [.12, .75, -.65, .32], [-.88, .21, -.42, .24], [.85, .52, .03, .18]
  ]
  for (let i = 0; i < points.count; i++) {
    v.fromBufferAttribute(points, i)
    const {x, y, z} = v
    let radius = .87
    for (let f = 3; f < 180; f *= 2.1) {
      radius += (.36 / f) * Math.sin(f * (x + .8*y)) * Math.cos(f * (z - .7*x)) * Math.cos(f*y)
    }
    for (const [a, b, c, size] of craters) {
      const d = Math.hypot(x-a, y-b, z-c) / size
      radius += size * (.1 * Math.exp(-45 * (d-1)**2) - .42 * Math.max(0, 1 - d*d))
    }
    points.setXYZ(i, (x - .15*y)*radius, y*.81*radius, z*.89*radius)
  }
  shape.computeVertexNormals()
  shape.computeBoundingSphere()
  const scale = .96 / shape.boundingSphere.radius
  shape.scale(scale, scale, scale)
  return shape
}

const rockShader = {
  vertexShader: `
    varying vec2 coord;
    varying vec3 face;
    void main() {
      coord = uv;
      face = normalMatrix * normal;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: `
    varying vec2 coord;
    varying vec3 face;
    uniform sampler2D dayMap;
    void main() {
      float stone = texture2D(dayMap, coord).r;
      float fine = texture2D(dayMap, coord * 2.).r;
      float relief = stone + .55 * fine;
      vec3 n = normalize(face + 4. * vec3(-dFdx(relief), -dFdy(relief), 0.));
      vec3 sun = normalize(vec3(-.8, .72, .43));
      float diffuse = max(dot(sun, n), 0.);
      vec3 color = vec3(1.04, 1., .96) * (.08 + 1.31 * diffuse) * max(.15, relief - .37);
      color += vec3(.10, .14, .2) * pow(1. - abs(n.z), 2.);
      gl_FragColor = vec4(color, 1.);
    }`
}

function createBody(canvas, rock) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: rock })
  const renderer = context && new THREE.WebGLRenderer({ canvas, context, alpha: true })
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 8)
  camera.position.z = 3
  const scene = new THREE.Scene()
  const center = new THREE.Vector2()
  const uniforms = { center: { value: center } }
  const names = rock ? ['stone'] : earthMaps
  const images = names.map(() => new Image())
  let mesh, paint, disposed = false
  let yaw = 0, pitch = 0, lastSize = 0

  function draw(turn = 0, tilt = 0) {
    const ratio = rock ? 2 : Math.min(devicePixelRatio, 2)
    const size = Math.min(renderer ? 2048 : 720, Math.round(canvas.clientWidth * ratio))
    if (disposed || (size === lastSize && turn === yaw && tilt === pitch)) return
    yaw = turn
    pitch = tilt
    if (!size || !paint) {
      lastSize = 0
      return
    }
    center.set(longitude - yaw, latitude + pitch)
    if (size !== lastSize) {
      if (renderer) renderer.setSize(size, size, false)
      else canvas.width = canvas.height = size
      lastSize = size
    }
    paint()
  }

  async function load() {
    await Promise.all(images.map((image, i) => {
      image.src = new URL('./assets/' + names[i] + '.jpg', import.meta.url)
      return image.decode()
    }))
    if (disposed) return
    if (renderer) {
      images.forEach((image, i) => {
        const texture = new THREE.Texture(image)
        if (!rock) {
          texture.minFilter = THREE.LinearFilter
          texture.generateMipmaps = false
        }
        texture.wrapS = THREE.RepeatWrapping
        if (rock) texture.wrapT = THREE.RepeatWrapping
        texture.needsUpdate = true
        uniforms[['dayMap', 'nightMap', 'surfaceMap'][i]] = { value: texture }
      })
      const material = new THREE.ShaderMaterial({ ...(rock ? rockShader : globeShader), uniforms, transparent: true })
      mesh = new THREE.Mesh(rock ? rockGeometry() : new THREE.PlaneGeometry(2, 2), material)
      scene.add(mesh)
      paint = () => {
        if (rock) mesh.rotation.set(pitch, yaw, .39)
        renderer.render(scene, camera)
      }
    } else {
      paint = softwarePaint(canvas, images, center, rock)
    }
    draw(yaw, pitch)
  }

  function restore() {
    lastSize = 0
    draw(yaw, pitch)
  }

  function dispose() {
    disposed = true
    canvas.removeEventListener('webglcontextrestored', restore)
    for (const { value } of Object.values(uniforms)) if (value.isTexture) value.dispose()
    mesh?.geometry.dispose()
    mesh?.material.dispose()
    renderer?.dispose()
  }

  canvas.addEventListener('webglcontextrestored', restore)
  load().catch(error => {
    canvas.title = rock ? 'Asteroid texture unavailable' : 'Earth textures unavailable'
    console.error(canvas.title, error)
  })
  return { draw, dispose }
}

function softwarePaint(canvas, images, center, rock) {
  const output = canvas.getContext('2d')
  const source = document.createElement('canvas')
  source.width = 2048
  source.height = 1024
  const ctx = source.getContext('2d', { willReadFrequently: true })
  const [day, night, surface] = images.map(image => {
    ctx.drawImage(image, 0, 0, 2048, 1024)
    return ctx.getImageData(0, 0, 2048, 1024).data
  })
  return () => {
    const size = canvas.width
    const pixels = output.createImageData(size, size)
    const c = Math.cos(center.y), s = Math.sin(center.y)
    for (let j = 0; j < size; j++) {
      const y = (1 - 2*j/size) / (rock ? .76 : .93)
      for (let i = 0; i < size; i++) {
        const x = (2*i/size - 1) / .93
        const r2 = x*x + y*y + (rock ? .08*Math.sin(9*x + 11*y) + .13*x*y : 0)
        if (r2 > 1) continue
        const z = Math.sqrt(1 - r2)
        const u = Math.floor(1024 + 1024*(Math.atan2(x, c*z - s*y) + center.x)/Math.PI) & 2047
        const v = Math.floor(512 - 1024*Math.asin(Math.max(-1, Math.min(1, c*y + s*z)))/Math.PI)
        const index = 4*(2048*Math.min(v, 1023) + u)
        const light = Math.max(0, -.8*x + .56*y + .28*z)
        const lit = Math.min(1, light*5)
        const cloud = rock ? 0 : surface[index+2]/255
        const out = 4*(j*size+i)
        for (let k = 0; k < 3; k++) {
          const color = day[index+k]*(1-cloud) + 255*cloud
          pixels.data[out+k] = rock ? color*(.1 + light*1.35)
            : color*lit*(.55 + .62*light) + night[index+k]*(1-lit) + k*k*37*(1-z)**3
        }
        pixels.data[out+3] = 255
      }
    }
    output.putImageData(pixels, 0, 0)
  }
}

export const createGlobe = canvas => createBody(canvas, false)
export const createRock = canvas => createBody(canvas, true)
