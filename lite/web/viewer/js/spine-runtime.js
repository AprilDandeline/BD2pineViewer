'use strict'

// Runtime identity belongs to the model, never to the last file opened.
// Even classes with the same name across runtimes fail each other's instanceof checks.
const SpineRuntime = (() => {
  const surfaces = new WeakMap()

  function inspect(raw, binary) {
    let version
    if (binary) {
      // Spine 4.1/4.2: 64-bit hash, varint UTF-8 byte count + 1, then version.
      // A valid version is short enough to fit a single varint byte.
      const bytes = raw[8] - 1
      if (bytes > 0 && bytes <= 32 && raw.length >= 9 + bytes)
        version = String.fromCharCode(...raw.subarray(9, 9 + bytes))
    } else version = raw?.skeleton?.spine
    version = typeof version === 'string' ? version.trim() : ''
    const match = /^(\d+\.\d+)(?:\.\d+)?$/.exec(version)
    const family = match?.[1]
    if (family !== '4.1' && family !== '4.2') {
      const err = new Error('Unsupported Spine version')
      err.spineVersion = match ? version : ''
      throw err
    }
    const lib = family === '4.1' ? window.spine41 : window.spine
    if (!lib?.Skeleton || !lib?.SceneRenderer) {
      const err = new Error('Missing Spine runtime')
      err.missingRuntime = family
      throw err
    }
    return {version, family, lib}
  }

  function surface(canvas, lib, config) {
    let byLibrary = surfaces.get(canvas)
    if (!byLibrary) surfaces.set(canvas, byLibrary = new Map())
    if (!byLibrary.has(lib)) {
      const ctx = new lib.ManagedWebGLRenderingContext(canvas, config)
      if (!ctx.gl) throw new Error('WebGL unavailable')
      const renderer = new lib.SceneRenderer(canvas, ctx)
      byLibrary.set(lib, {ctx, renderer})
    }
    return byLibrary.get(lib)
  }

  function updateWorld(model, dt, reset = false) {
    const {lib, skel} = model
    if (lib.Physics) {
      skel.update(dt)
      skel.updateWorldTransform(reset ? lib.Physics.reset : lib.Physics.update)
    } else skel.updateWorldTransform()
  }

  function newState(lib, data) {
    return new lib.AnimationState(new lib.AnimationStateData(data))
  }

  async function build(canvas, config, text, raw, binary, image) {
    const {version, family, lib} = inspect(raw, binary)
    const atlas = new lib.TextureAtlas(text.replace(/^\uFEFF/, ''))
    if (!atlas.pages.length) throw new Error('Missing atlas texture')
    const find = atlas.findRegion.bind(atlas)
    atlas.findRegion = name => find(name) || atlas.regions.find(r => r.name.trim() === String(name).trim())
    const {ctx, renderer} = surface(canvas, lib, config)
    const textures = []
    try {
      for (const page of atlas.pages) {
        const tex = new lib.GLTexture(ctx, await image(page.name))
        textures.push(tex)
        page.setTexture(tex)
      }
      const loader = new lib.AtlasAttachmentLoader(atlas)
      const reader = binary ? new lib.SkeletonBinary(loader) : new lib.SkeletonJson(loader)
      // Both binary readers create a DataView from the underlying buffer.
      const input = binary && raw.byteOffset ? new Uint8Array(raw) : raw
      const data = reader.readSkeletonData(input)
      const model = {version, family, lib, ctx, renderer, textures, pma: !!atlas.pages[0].pma,
        data, skel: new lib.Skeleton(data), state: newState(lib, data)}
      updateWorld(model, 0, true)
      return model
    } catch (err) {
      textures.forEach(t => t.dispose())
      throw err
    }
  }

  return Object.freeze({inspect, build, updateWorld, newState})
})()
