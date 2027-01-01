import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { BB, LIFT } from '../geometry'
import { PART_IDS, type PartId } from '../parts'
import { useBike } from '../store'
import { CameraRig } from './camera'
import { Gestures } from './gestures'
import { MODELS } from './models'
import { Rig } from './rig'

/** One rig for the page. Buttons in the panel move parts through it too. */
export const rig = new Rig()
let cameraRig: CameraRig | null = null
let wake = () => {}

export const actions = {
  remove(id: PartId) { useBike.getState().setFitted(id, false); rig.toFloor(id); wake() },
  fit(id: PartId) { useBike.getState().setFitted(id, true); rig.toMount(id); wake() },
  wiggle(id: PartId) { rig.wiggle(id); wake() },
  resetView() { cameraRig?.home(); wake() },
}

// Tests render in software, so they use a small shadow map and plain pixels.
const SHADOW: [number, number] = import.meta.env.MODE === 'e2e' ? [512, 512] : [2048, 2048]
const GHOST = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false })
const GHOST_NEAR = new THREE.MeshBasicMaterial({ color: '#0fa05a', transparent: true, opacity: 0.8, depthWrite: false })

/** Rings that point out what is in the way, drawn over everything else. */
const RINGS = Array.from({ length: 3 }, () => {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1, 48),
    new THREE.MeshBasicMaterial({ color: '#e3262e', depthTest: false, transparent: true }),
  )
  ring.renderOrder = 10
  return ring
})

function Bike() {
  const { camera, gl, scene, size, invalidate } = useThree()
  const gestures = useRef<Gestures | null>(null)
  const ghost = useRef<{ part: PartId; object: THREE.Object3D } | null>(null)
  const cam = useMemo(() => new CameraRig(camera as THREE.PerspectiveCamera), [camera])

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const setCalm = () => { rig.calm = calm.matches }
    setCalm()
    calm.addEventListener('change', setCalm)
    cameraRig = cam
    wake = invalidate
    const g = new Gestures(gl.domElement, rig, cam, invalidate)
    gestures.current = g
    const detach = g.attach()
    if (import.meta.env.MODE === 'e2e') Object.assign(window, { __bike: { g, rig, cam, store: useBike } })
    return () => { calm.removeEventListener('change', setCalm); detach() }
  }, [cam, gl, invalidate])

  useEffect(() => { cam.resize(size.width / size.height); invalidate() }, [cam, size, invalidate])

  // Light up the chosen part, and anything in its way.
  const selected = useBike((s) => s.selected)
  const blockers = useBike((s) => s.message?.blockers)
  useEffect(() => {
    for (const [id, object] of rig.objects) {
      const glow = blockers?.includes(id) ? '#ff2a2a' : id === selected ? '#2f7bff' : null
      object.traverse((o) => {
        const m = (o as THREE.Mesh).material
        if (!(m instanceof THREE.MeshStandardMaterial)) return
        m.emissive.set(glow ?? '#000000')
        m.emissiveIntensity = blockers?.includes(id) ? 0.9 : 0.55
      })
    }
    invalidate()
  }, [selected, blockers, invalidate])

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 1 / 20)
    const g = gestures.current
    if (!g) return
    cam.tick(dt, rig.calm)
    g.tick(dt)
    rig.tick(dt)

    if (ghost.current && ghost.current.part !== g.ghost?.part) {
      scene.remove(ghost.current.object)
      ghost.current = null
    }
    if (g.ghost) {
      if (!ghost.current) {
        const object = rig.objects.get(g.ghost.part)!.clone()
        scene.add(object)
        ghost.current = { part: g.ghost.part, object }
      }
      const { object } = ghost.current
      const pose = rig.mountPose(g.ghost.part)
      object.position.copy(pose.pos)
      object.quaternion.copy(pose.quat)
      const material = g.ghost.near ? GHOST_NEAR : GHOST
      object.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).material = material
          o.castShadow = false
        }
      })
    }
    const inTheWay = useBike.getState().message?.blockers ?? []
    RINGS.forEach((ring, i) => {
      const id = inTheWay[i]
      ring.visible = id !== undefined
      if (!id) return
      const pos = rig.body(id).pos
      const pulse = rig.calm ? 1 : 1 + 0.16 * Math.sin(clock.elapsedTime * 7)
      ring.position.copy(pos)
      ring.quaternion.copy(camera.quaternion)
      // About 24 px across at any zoom.
      ring.scale.setScalar(pulse * 24 * (camera.position.distanceTo(pos) * 0.536) / size.height)
    })
    if (rig.busy || cam.busy || (inTheWay.length > 0 && !rig.calm)) invalidate()
  })

  return (
    <>
      {RINGS.map((ring, i) => <primitive key={i} object={ring} />)}
      {PART_IDS.map((id) => {
        const Model = MODELS[id]
        return (
          <group key={id} userData={{ part: id }} ref={(o) => { if (o) rig.objects.set(id, o); else rig.objects.delete(id) }}>
            <Model />
          </group>
        )
      })}
    </>
  )
}

function Stand() {
  const top = BB[1] + LIFT - 0.027
  return (
    <group>
      <mesh position={[0, top / 2, 0]} castShadow>
        <cylinderGeometry args={[0.014, 0.018, top, 20]} /><meshStandardMaterial color="#ffffff" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.008, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.15, 0.155, 0.016, 48]} /><meshStandardMaterial color="#ffffff" roughness={0.5} />
      </mesh>
    </group>
  )
}

export function Scene() {
  return (
    <Canvas
      frameloop="demand" dpr={import.meta.env.MODE === 'e2e' ? 1 : [1, 2]} shadows="percentage" flat
      camera={{ fov: 30, near: 0.1, far: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    >
      <hemisphereLight args={['#ffffff', '#ffdf80', 1.9]} />
      <directionalLight
        position={[1.4, 3.6, 2.4]} intensity={2.6} castShadow shadow-mapSize={SHADOW} shadow-bias={-0.0004}
        shadow-camera-left={-1.5} shadow-camera-right={1.5} shadow-camera-top={1.7} shadow-camera-bottom={-1.6} shadow-camera-far={8}
      />
      <directionalLight position={[-2, 1.5, -2.5]} intensity={1.1} />
      <Bike />
      <Stand />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[12, 12]} /><shadowMaterial color="#7a4b00" opacity={0.3} />
      </mesh>
    </Canvas>
  )
}
