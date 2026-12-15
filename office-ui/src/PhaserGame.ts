import Phaser from 'phaser'
import Game from './scenes/Game'
import Background from './scenes/Background'
import Bootstrap from './scenes/Bootstrap'

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'phaser-container',
  backgroundColor: '#93cbee',
  pixelArt: true, // Crisp nearest-neighbor scaling on all LimeZu pixel tilesets & spritesheets
  roundPixels: true,
  antialias: false,
  render: {
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    powerPreference: 'high-performance',
  },
  fps: {
    target: 60, // Balanced Cozy Studio smooth 60 FPS (FFmpeg Low-Power Guardrail pauses ambient FX)
    forceSetTimeOut: false,
  },
  scale: {
    mode: Phaser.Scale.ScaleModes.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { y: 0 },
      fixedStep: false,
      debug: false,
    },
  },
  autoFocus: true,
  scene: [Bootstrap, Background, Game],
}

const phaserGame = new Phaser.Game(config)

function installWebGLContextRecovery(game: Phaser.Game) {
  game.events.on(Phaser.Core.Events.CONTEXT_LOST, (renderer: any) => {
    if (!renderer || renderer.type !== Phaser.WEBGL) return

    const canvas = renderer.canvas as HTMLCanvasElement | undefined
    if (canvas && typeof renderer.contextLostHandler === 'function') {
      canvas.removeEventListener('webglcontextlost', renderer.contextLostHandler, false)
    }
    renderer.__staleRestoredHandler = renderer.contextRestoredHandler

    // Clear stale WebGL state and bypass Phaser 3.55.2 WebGLRenderer.init()
    // tempTextures cleanup loop typo (`for (var t = 0; i < this.maxTextures; t++)`).
    renderer.tempTextures = null
    renderer.blendModes = []
    renderer.textureIndexes = []
    renderer.supportedExtensions = null
    renderer.currentProgram = null
    renderer.currentFramebuffer = null
    renderer.fboStack = []
    renderer.currentBlendMode = Infinity
    renderer.currentScissorEnabled = false
    renderer.currentScissor = null
    renderer.scissorStack = []
    renderer.blankTexture = null
    renderer.whiteTexture = null
    renderer.isTextureClean = false
  })

  game.events.on(Phaser.Core.Events.CONTEXT_RESTORED, (renderer: any) => {
    if (!renderer || renderer.type !== Phaser.WEBGL) return

    const canvas = renderer.canvas as HTMLCanvasElement | undefined
    if (canvas && typeof renderer.__staleRestoredHandler === 'function') {
      canvas.removeEventListener('webglcontextrestored', renderer.__staleRestoredHandler, false)
      renderer.__staleRestoredHandler = null
    }

    // Remove stale TextureManager.READY listener attached by WebGLRenderer.init()
    // (READY already fired on startup) and avoid duplicate Scale.RESIZE listeners.
    game.textures.off(Phaser.Textures.Events.READY, renderer.boot, renderer)
    game.scale.off(Phaser.Scale.Events.RESIZE, renderer.onResize, renderer)

    // Re-upload all existing TextureSources & refresh cached Frame.glTexture references
    // before renderer.boot() caches __DEFAULT / __WHITE.
    const textureList = game.textures?.list as Record<string, any> | undefined
    if (textureList) {
      for (const key of Object.keys(textureList)) {
        const texture = textureList[key]
        if (!texture) continue
        const sources = Array.isArray(texture.source) ? texture.source : []
        for (const src of sources) {
          if (!src || src.isGLTexture) continue
          src.glTexture = null
          src.init(game)
        }
        if (texture.frames) {
          for (const frameKey of Object.keys(texture.frames)) {
            const frame = texture.frames[frameKey]
            if (frame && frame.source && !frame.source.isGLTexture) {
              frame.glTexture = frame.source.glTexture
            }
          }
        }
      }
    }

    // Boot PipelineManager (populates MULTI_PIPELINE so preRenderCamera -> setMulti() never sees null),
    // recreate renderTarget, and restore viewport/scissor state.
    if (typeof renderer.boot === 'function') {
      renderer.boot()
    }

    // Rebind existing GameObjects from old context's pipelines (and Tilemap tileset textures)
    // to the newly booted PipelineManager so nothing references GPU handles from the lost context.
    const refreshedTilemaps = new Set<any>()
    const rebindObject = (obj: any) => {
      if (!obj) return
      if (typeof obj.initPipeline === 'function') {
        const pipelineName = obj.defaultPipeline?.name
        obj.initPipeline(pipelineName)
      }
      if (obj.tilemap && !refreshedTilemaps.has(obj.tilemap)) {
        refreshedTilemaps.add(obj.tilemap)
        const tilesets = Array.isArray(obj.tilemap.tilesets) ? obj.tilemap.tilesets : []
        for (const tileset of tilesets) {
          if (tileset?.image && typeof tileset.setImage === 'function') {
            tileset.setImage(tileset.image)
          }
        }
      }
      if (Array.isArray(obj.list)) {
        for (const child of obj.list) {
          rebindObject(child)
        }
      }
    }

    for (const scene of game.scene?.scenes ?? []) {
      const children = scene.children?.list
      if (Array.isArray(children)) {
        for (const child of children) {
          rebindObject(child)
        }
      }
    }

    if (typeof renderer.resetTextures === 'function') {
      renderer.resetTextures(true)
    }
  })
}

installWebGLContextRecovery(phaserGame)

;(window as any).game = phaserGame

export default phaserGame
