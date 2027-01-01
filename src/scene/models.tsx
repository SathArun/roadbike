import { useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  BB, CROWN, FRONT_AXLE, HEAD_TOP, REAR_AXLE, SEAT_TOP, SEAT_UP, STEER_UP, WHEEL_R,
  add, mul, sub, type V3,
} from '../geometry'
import type { PartId } from '../parts'

const BLUE = '#1f45c8'
const BLACK = '#1b1c20'
const DARK = '#2c2e35'
const METAL = '#c9ced6'
const RED = '#e3262e'

const Mat = ({ c, metal = 0.1, rough = 0.45 }: { c: string; metal?: number; rough?: number }) => (
  <meshStandardMaterial color={c} metalness={metal} roughness={rough} />
)

/** A straight tube between two points. */
function Tube({ a, b, r, r2 = r, c = BLUE, metal, rough }: {
  a: V3; b: V3; r: number; r2?: number; c?: string; metal?: number; rough?: number
}) {
  const { pos, quat, len } = useMemo(() => {
    const d = new THREE.Vector3(...sub(b, a))
    const len = d.length()
    return {
      len,
      pos: mul(add(a, b), 0.5),
      quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len)),
    }
  }, [a, b])
  return (
    <mesh position={pos} quaternion={quat} castShadow>
      <cylinderGeometry args={[r2, r, len, 20]} />
      <Mat c={c} metal={metal} rough={rough} />
    </mesh>
  )
}

const Ball = ({ at, r, c = BLUE }: { at: V3; r: number; c?: string }) => (
  <mesh position={at} castShadow><sphereGeometry args={[r, 20, 14]} /><Mat c={c} /></mesh>
)

const onTube = (a: V3, b: V3, t: number): V3 => add(a, mul(sub(b, a), t))
const z = (v: V3, dz: number): V3 => [v[0], v[1], dz]

function Frame() {
  const seatJoin = onTube(BB, SEAT_TOP, 0.94)
  const headHigh = onTube(CROWN, HEAD_TOP, 0.84)
  const headLow = onTube(CROWN, HEAD_TOP, 0.26)
  const stayTop = onTube(BB, SEAT_TOP, 0.78)
  return (
    <>
      <Tube a={BB} b={headLow} r={0.027} r2={0.024} />
      <Tube a={seatJoin} b={headHigh} r={0.015} r2={0.02} />
      <Tube a={BB} b={SEAT_TOP} r={0.02} r2={0.018} />
      <Tube a={add(CROWN, mul(STEER_UP, 0.002))} b={HEAD_TOP} r={0.027} r2={0.024} />
      <Tube a={onTube(BB, SEAT_TOP, 0.965)} b={SEAT_TOP} r={0.0215} c={DARK} />
      <Tube a={z(BB, -0.042)} b={z(BB, 0.042)} r={0.027} />
      <Tube a={z(BB, -0.044)} b={z(BB, 0.044)} r={0.016} c={BLACK} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Tube a={z(BB, s * 0.034)} b={z(REAR_AXLE, s * 0.074)} r={0.012} r2={0.008} />
          <Tube a={z(stayTop, s * 0.016)} b={z(REAR_AXLE, s * 0.074)} r={0.008} r2={0.007} />
          <Tube a={z(REAR_AXLE, s * 0.068)} b={z(REAR_AXLE, s * 0.08)} r={0.017} c={DARK} />
        </group>
      ))}
    </>
  )
}

function Fork() {
  const tip = sub(FRONT_AXLE, CROWN)
  const legs = useMemo(() => [-1, 1].map((s) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.012, s * 0.014),
      new THREE.Vector3(0.016, -0.05, s * 0.036),
      new THREE.Vector3(tip[0] * 0.5, tip[1] * 0.5, s * 0.05),
      new THREE.Vector3(tip[0], tip[1], s * 0.061),
    ])
    return new THREE.TubeGeometry(curve, 32, 0.0105, 14)
  }), [tip[0], tip[1]])
  return (
    <>
      {legs.map((g, i) => <mesh key={i} geometry={g} castShadow><Mat c={BLUE} /></mesh>)}
      <Ball at={[0, -0.014, 0]} r={0.026} />
      <Tube a={[0, 0, 0]} b={mul(STEER_UP, 0.2)} r={0.0143} c={DARK} />
      {[-1, 1].map((s) => (
        <Tube key={s} a={z(tip, s * 0.055)} b={z(tip, s * 0.067)} r={0.016} c={DARK} />
      ))}
    </>
  )
}

function Axle({ half }: { half: number }) {
  return (
    <>
      <Tube a={[0, 0, -half]} b={[0, 0, half]} r={0.0075} c={RED} />
      {/* Threaded tip, poking out far enough to see from the drive side. */}
      <Tube a={[0, 0, half]} b={[0, 0, half + 0.009]} r={0.0115} c={RED} />
      <Tube a={[0, 0, -half - 0.012]} b={[0, 0, -half]} r={0.017} c={RED} />
      <mesh position={[0, 0.026, -half - 0.009]} castShadow>
        <boxGeometry args={[0.016, 0.06, 0.009]} /><Mat c={RED} />
      </mesh>
    </>
  )
}

const spokeAxis = new THREE.Vector3(0, 1, 0)
function Wheel({ hub }: { hub: number }) {
  const { rim, spokes } = useMemo(() => {
    const profile = [[0.272, 0], [0.285, 0.0105], [0.306, 0.0125], [0.314, 0.0115], [0.314, -0.0115], [0.306, -0.0125], [0.285, -0.0105], [0.272, 0]]
    const rim = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 72)
    const n = 24
    const spokes = Array.from({ length: n }, (_, i) => {
      const side = i % 2 ? 1 : -1
      const at = (i / n) * Math.PI * 2
      const lean = at + (i % 4 < 2 ? 1 : -1) * 1.1
      const a = new THREE.Vector3(Math.cos(lean) * 0.023, Math.sin(lean) * 0.023, side * hub * 0.55)
      const b = new THREE.Vector3(Math.cos(at) * 0.275, Math.sin(at) * 0.275, 0)
      const d = b.clone().sub(a)
      const g = new THREE.CylinderGeometry(0.0015, 0.0015, d.length(), 5)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(spokeAxis, d.normalize()))
      return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    })
    return { rim, spokes: mergeGeometries(spokes) }
  }, [hub])
  return (
    <>
      <mesh castShadow><torusGeometry args={[WHEEL_R - 0.0145, 0.0145, 14, 80]} /><Mat c={BLACK} rough={0.85} /></mesh>
      <mesh geometry={rim} rotation-x={Math.PI / 2} castShadow><Mat c={DARK} rough={0.35} /></mesh>
      <mesh geometry={spokes} castShadow><Mat c="#4a4d57" /></mesh>
      <Tube a={[0, 0, -hub]} b={[0, 0, hub]} r={0.015} c={BLACK} />
      {[-1, 1].map((s) => (
        <Tube key={s} a={[0, 0, s * hub * 0.5]} b={[0, 0, s * hub * 0.6]} r={0.027} c={BLACK} />
      ))}
      <mesh position={[0, 0, -hub * 0.82]} castShadow>
        <ringGeometry args={[0.058, 0.08, 48]} />
        <meshStandardMaterial color={METAL} metalness={0.5} roughness={0.35} side={THREE.DoubleSide} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => {
        const t = (i / 5) * Math.PI * 2
        const zz = -hub * 0.82
        return <Tube key={i} a={[Math.cos(t) * 0.018, Math.sin(t) * 0.018, zz]} b={[Math.cos(t + 0.4) * 0.06, Math.sin(t + 0.4) * 0.06, zz]} r={0.0035} c={BLACK} />
      })}
      {/* Invisible disc, so a finger between the spokes still takes hold of the wheel. */}
      <mesh visible={false} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[WHEEL_R, WHEEL_R, 0.02, 32]} />
      </mesh>
    </>
  )
}

const Seatpost = () => (
  <>
    <Tube a={mul(SEAT_UP, -0.13)} b={mul(SEAT_UP, 0.18)} r={0.0145} c={BLACK} />
    <Tube a={add(mul(SEAT_UP, 0.185), [0, 0, -0.024])} b={add(mul(SEAT_UP, 0.185), [0, 0, 0.024])} r={0.014} c={METAL} metal={0.5} />
  </>
)

function Saddle() {
  const shell = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(0.14, 0)
    s.bezierCurveTo(0.14, 0.022, 0.1, 0.018, 0.05, 0.022)
    s.bezierCurveTo(-0.02, 0.03, -0.05, 0.066, -0.1, 0.066)
    s.bezierCurveTo(-0.128, 0.066, -0.122, 0.02, -0.112, 0)
    s.bezierCurveTo(-0.122, -0.02, -0.128, -0.066, -0.1, -0.066)
    s.bezierCurveTo(-0.05, -0.066, -0.02, -0.03, 0.05, -0.022)
    s.bezierCurveTo(0.1, -0.018, 0.14, -0.022, 0.14, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.008, bevelSegments: 5, curveSegments: 20 })
  }, [])
  return (
    <>
      <mesh geometry={shell} rotation-x={-Math.PI / 2} position-y={0.03} castShadow><Mat c={BLACK} rough={0.6} /></mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Tube a={[-0.05, 0, s * 0.02]} b={[0.045, 0, s * 0.02]} r={0.0038} c={METAL} metal={0.5} />
          <Tube a={[-0.05, 0, s * 0.02]} b={[-0.095, 0.027, s * 0.026]} r={0.0038} c={METAL} metal={0.5} />
          <Tube a={[0.045, 0, s * 0.02]} b={[0.1, 0.027, s * 0.008]} r={0.0038} c={METAL} metal={0.5} />
        </group>
      ))}
    </>
  )
}

/** Every model is drawn around its own pivot, in bike orientation. */
export const MODELS: Record<PartId, () => React.ReactNode> = {
  frame: Frame,
  fork: Fork,
  'front-axle': () => <Axle half={0.068} />,
  'front-wheel': () => <Wheel hub={0.05} />,
  'rear-axle': () => <Axle half={0.081} />,
  'rear-wheel': () => <Wheel hub={0.066} />,
  seatpost: Seatpost,
  saddle: Saddle,
}
