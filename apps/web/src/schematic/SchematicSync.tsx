import { useEffect, useMemo, useState } from 'react';
import ELK, { type ElkExtendedEdge } from 'elkjs/lib/elk.bundled.js';
import {
  OPTICAL_MEDIA,
  solveDiffractionGrating,
  solveElectronMicroscope,
  solveHallEffect,
  solveNewtonsRings,
  solveOpticalFibreNA,
  solvePlanckPhotocell,
  solvePt100,
  solveUltrasonic,
  solveWedgeFilm,
  type CircuitComponent,
  type NetId,
} from '@techne/engine';
import { WAVELENGTH_FILTERS } from '../data/experiments.js';
import { MechanicsSchematicTwin } from './MechanicsSchematicTwin.js';
import { useLab } from '../store/labStore.js';

interface NodeLayout {
  id: string;
  comp: CircuitComponent;
  nets: NetId[];
  x: number;
  y: number;
  orientation: 'H' | 'V';
  flipped?: boolean;
  label: string;
  pins: Array<{ x: number; y: number; net: NetId }>;
}

interface RoutedEdge {
  key: string;
  net: NetId;
  path: string;
  voltage: number;
}

const elk = new ELK();

function formatVoltage(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '--';
  if (Math.abs(v) < 0.005) return '0.00V';
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}V`;
}

function formatCurrent(iA: number | undefined): string {
  if (iA === undefined || !Number.isFinite(iA)) return '';
  const abs = Math.abs(iA);
  if (abs < 1e-7) return '0 uA';
  if (abs < 1e-3) return `${(iA * 1e6).toFixed(1)} uA`;
  if (abs < 1) return `${(iA * 1e3).toFixed(2)} mA`;
  return `${iA.toFixed(2)} A`;
}

function manhattanPath(ax: number, ay: number, bx: number, by: number, bias: number): string {
  if (Math.abs(ax - bx) < 2 || Math.abs(ay - by) < 2) {
    return `M ${ax} ${ay} L ${bx} ${by}`;
  }
  const midY = (ay + by) / 2 + bias;
  return `M ${ax} ${ay} L ${ax} ${midY} L ${bx} ${midY} L ${bx} ${by}`;
}

function ComponentSymbol({
  node,
  hovered,
  opticalColor,
  branchCurrentA,
  onHover,
}: {
  node: NodeLayout;
  hovered: boolean;
  opticalColor: string;
  branchCurrentA: number | undefined;
  onHover: (id: string | null) => void;
}) {
  const { comp, x, y, orientation, flipped, label } = node;
  const rot = orientation === 'V' ? (flipped ? -90 : 90) : (flipped ? 180 : 0);
  const stroke = hovered ? '#3fe4ff' : '#e2e8f0';
  const fill = hovered ? 'rgba(63, 228, 255, 0.14)' : '#0f141c';

  return (
    <g
      data-testid={`sch-comp-${comp.id}`}
      style={{ cursor: 'pointer' }}
      onMouseEnter={() => onHover(comp.id)}
      onMouseLeave={() => onHover(null)}
    >
      <circle cx={x} cy={y} r={26} fill="transparent" />
      <g transform={`translate(${x}, ${y}) rotate(${rot})`}>
        {/* Lead stubs */}
        <line x1={-28} y1={0} x2={-16} y2={0} stroke={stroke} strokeWidth={1.8} />
        <line x1={16} y1={0} x2={28} y2={0} stroke={stroke} strokeWidth={1.8} />

        {comp.kind === 'resistor' && (
          <path
            d="M -16 0 L -13 -6 L -8 6 L -3 -6 L 2 6 L 7 -6 L 12 6 L 16 0"
            fill="none"
            stroke={comp.id === 'RL' ? '#60a5fa' : stroke}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        )}

        {(comp.kind === 'zener' || comp.kind === 'diode') && (
          <g>
            {/* pins[0]=anode (-28), pins[1]=cathode (+28) */}
            <polygon points="-9,-8 7,0 -9,8" fill={fill} stroke={stroke} strokeWidth={1.8} />
            {comp.kind === 'zener' ? (
              <path
                d="M 4 -9 L 8 -7 L 8 7 L 12 9"
                fill="none"
                stroke="#f97316"
                strokeWidth={2}
                strokeLinecap="round"
              />
            ) : (
              <line x1={8} y1={-8} x2={8} y2={8} stroke={stroke} strokeWidth={2} />
            )}
          </g>
        )}

        {comp.kind === 'photodiode' && (
          <g>
            <polygon points="-9,-8 7,0 -9,8" fill={fill} stroke={stroke} strokeWidth={1.8} />
            <line x1={8} y1={-8} x2={8} y2={8} stroke={stroke} strokeWidth={2} />
            <circle cx={0} cy={0} r={16} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={1} strokeDasharray="3 2" />
            {/* Photon arrows pointing at diode junction */}
            <line x1={-12} y1={-21} x2={-3} y2={-12} stroke={opticalColor} strokeWidth={2} />
            <line x1={-3} y1={-21} x2={6} y2={-12} stroke={opticalColor} strokeWidth={2} />
          </g>
        )}

        {comp.kind === 'dc_voltage_source' && (
          <g>
            <circle cx={0} cy={0} r={15} fill={fill} stroke="#22e56b" strokeWidth={1.8} />
            {/* pins[0]=(+) on -28 side, pins[1]=(-) on +28 side */}
            <path d="M -9 0 h 6 M -6 -3 v 6" stroke="#22e56b" strokeWidth={1.6} />
            <line x1={4} y1={0} x2={10} y2={0} stroke="#94a3b8" strokeWidth={1.6} />
          </g>
        )}

        {comp.kind === 'dmm' && (
          <g>
            <circle cx={0} cy={0} r={15} fill={fill} stroke="#f59e0b" strokeWidth={1.9} />
            <text
              x={0}
              y={4}
              textAnchor="middle"
              fill="#fbbf24"
              fontSize={9}
              fontFamily="IBM Plex Mono, monospace"
              fontWeight="700"
              transform={`rotate(${-rot})`}
            >
              {comp.mode === 'DC_UA'
                ? 'μA'
                : comp.mode === 'DC_MA'
                  ? 'mA'
                  : comp.mode === 'DC_10A'
                    ? '10A'
                    : comp.mode === 'OHMS'
                      ? 'Ω'
                      : 'V'}
            </text>
          </g>
        )}

        {comp.kind === 'capacitor' && (
          <g>
            <line x1={-16} y1={0} x2={-4} y2={0} stroke={stroke} strokeWidth={1.8} />
            <line x1={-4} y1={-9} x2={-4} y2={9} stroke="#60a5fa" strokeWidth={2.2} />
            <line x1={4} y1={-9} x2={4} y2={9} stroke="#60a5fa" strokeWidth={2.2} />
            <line x1={4} y1={0} x2={16} y2={0} stroke={stroke} strokeWidth={1.8} />
          </g>
        )}

        {comp.kind === 'inductor' && (
          <path
            d="M -16 0 A 4 4 0 0 1 -8 0 A 4 4 0 0 1 0 0 A 4 4 0 0 1 8 0 A 4 4 0 0 1 16 0"
            fill="none"
            stroke="#f59e0b"
            strokeWidth={2}
          />
        )}

        {comp.kind === 'switch' && (
          <g>
            <circle cx={-10} cy={0} r={2.3} fill={stroke} />
            <circle cx={10} cy={0} r={2.3} fill={stroke} />
            <line
              x1={-10}
              y1={0}
              x2={comp.closed ? 10 : 7}
              y2={comp.closed ? 0 : -9}
              stroke={comp.closed ? '#22e56b' : '#ef4444'}
              strokeWidth={2.2}
            />
          </g>
        )}

        {(comp.kind === 'bjt_npn' || comp.kind === 'mosfet_n') && (
          <g>
            <circle cx={0} cy={0} r={14} fill={fill} stroke={stroke} strokeWidth={1.7} />
            <line x1={-4} y1={-8} x2={-4} y2={8} stroke={stroke} strokeWidth={2.2} />
            <line x1={-4} y1={-4} x2={7} y2={-9} stroke={stroke} strokeWidth={1.8} />
            <line x1={-4} y1={4} x2={7} y2={9} stroke="#22e56b" strokeWidth={1.8} />
          </g>
        )}

        {comp.kind !== 'resistor' &&
          comp.kind !== 'capacitor' &&
          comp.kind !== 'inductor' &&
          comp.kind !== 'switch' &&
          comp.kind !== 'bjt_npn' &&
          comp.kind !== 'mosfet_n' &&
          comp.kind !== 'zener' &&
          comp.kind !== 'diode' &&
          comp.kind !== 'photodiode' &&
          comp.kind !== 'dc_voltage_source' &&
          comp.kind !== 'dmm' && (
            <rect x={-14} y={-9} width={28} height={18} rx={3} fill={fill} stroke={stroke} strokeWidth={1.8} />
          )}
      </g>

      <text
        x={orientation === 'V' ? x + 22 : x}
        y={orientation === 'V' ? y - 3 : y - 15}
        textAnchor={orientation === 'V' ? 'start' : 'middle'}
        fill={hovered ? '#3fe4ff' : '#cbd5e1'}
        fontSize={10.5}
        fontFamily="IBM Plex Mono, monospace"
        fontWeight={600}
      >
        {label}
      </text>

      {branchCurrentA !== undefined && (
        <text
          x={orientation === 'V' ? x + 22 : x}
          y={orientation === 'V' ? y + 11 : y + 23}
          textAnchor={orientation === 'V' ? 'start' : 'middle'}
          fill="#3fe4ff"
          fontSize={9.5}
          fontFamily="IBM Plex Mono, monospace"
          stroke="#070a0f"
          strokeWidth={3}
          paintOrder="stroke"
        >
          {formatCurrent(branchCurrentA)}
        </text>
      )}
    </g>
  );
}

export function SchematicSync() {
  const {
    spec,
    optics,
    solved,
    hoveredId,
    setHoveredId,
    acRlc,
    solvedAcRlc,
    threePhase,
    solvedThreePhase,
    transformer,
    solvedTransformer,
    dcMachine,
    solvedDcMachine,
    microscope,
    laser,
    planck,
    pt100,
    hall,
    ultrasonic,
    electronScope,
  } = useLab();
  const [elkNodes, setElkNodes] = useState<NodeLayout[] | null>(null);
  const [elkEdges, setElkEdges] = useState<RoutedEdge[] | null>(null);

  const hintMap = useMemo(() => {
    const m = new Map<string, (typeof spec.schematicHints)[number]>();
    for (const h of spec.schematicHints) m.set(h.id, h);
    return m;
  }, [spec.schematicHints]);

  // Use crisp declarative layout whenever hints cover all placed components; otherwise run ELK orthogonal router
  const useDeclarative =
    spec.schematicHints.length > 0 &&
    solved.netlist.components.every((c) => hintMap.has(c.component.id));

  const declarativeGraph = useMemo(() => {
    if (!useDeclarative) return null;

    // Locate ground/reference net & neighbor x coordinates so vertical diodes/resistors never draw upside-down or crossed
    const psu = solved.netlist.components.find((c) => c.component.kind === 'dc_voltage_source');
    const gndNet = psu?.nets[1] ?? null;
    const netXs = new Map<NetId, number[]>();
    for (const { component, nets } of solved.netlist.components) {
      const h = hintMap.get(component.id);
      if (!h) continue;
      for (const n of nets) {
        if (!n) continue;
        const arr = netXs.get(n) ?? [];
        arr.push(h.x);
        netXs.set(n, arr);
      }
    }

    const avgOtherX = (net: NetId, selfX: number) => {
      const list = (netXs.get(net) ?? []).filter((vx) => Math.abs(vx - selfX) > 2);
      if (list.length === 0) return selfX;
      return list.reduce((a, b) => a + b, 0) / list.length;
    };

    const nodes: NodeLayout[] = solved.netlist.components.map(({ component, nets }) => {
      const h = hintMap.get(component.id)!;
      const orientation = h.orientation ?? 'H';
      let flipped = false;
      const fixedPinOrder = component.kind === 'dc_voltage_source' || component.kind === 'dmm';
      if (!fixedPinOrder && nets.length >= 2) {
        if (orientation === 'V') {
          const v0 = solved.solution.nodeVoltages[nets[0]] ?? 0;
          const v1 = solved.solution.nodeVoltages[nets[1]] ?? 0;
          if ((gndNet && nets[0] === gndNet && nets[1] !== gndNet) || (!gndNet && v1 > v0 + 1e-4)) {
            flipped = true;
          } else if (gndNet && nets[1] !== gndNet && nets[0] !== gndNet && v1 > v0 + 1e-4) {
            flipped = true;
          }
        } else {
          const x0 = avgOtherX(nets[0], h.x);
          const x1 = avgOtherX(nets[1], h.x);
          if (x0 > x1 + 15) flipped = true;
        }
      }

      const firstNet = flipped ? nets[1] : nets[0];
      const secondNet = flipped ? nets[0] : nets[1];
      const pins =
        orientation === 'V'
          ? [
              { x: h.x, y: h.y - 28, net: firstNet },
              { x: h.x, y: h.y + 28, net: secondNet },
            ]
          : [
              { x: h.x - 28, y: h.y, net: firstNet },
              { x: h.x + 28, y: h.y, net: secondNet },
            ];
      const valLabel =
        component.kind === 'resistor'
          ? `${component.id} ${component.resistanceOhms >= 1000 ? `${(component.resistanceOhms / 1000).toFixed(1)}k` : `${component.resistanceOhms}Ω`}`
          : h.label ?? component.id;
      return { id: component.id, comp: component, nets, x: h.x, y: h.y, orientation, flipped, label: valLabel, pins };
    });

    // Group pins by NetId, sort left-to-right to keep bus traces uncrossed, and place labels cleanly outside component bodies
    const byNet = new Map<NetId, Array<{ x: number; y: number }>>();
    for (const n of nodes) {
      for (const p of n.pins) {
        if (!p.net) continue;
        const arr = byNet.get(p.net) ?? [];
        arr.push({ x: p.x, y: p.y });
        byNet.set(p.net, arr);
      }
    }

    const edges: RoutedEdge[] = [];
    const netNodes: Array<{ net: NetId; x: number; y: number; v: number; below?: boolean }> = [];
    let biasIdx = 0;

    byNet.forEach((rawPts, net) => {
      const pts = [...rawPts].sort((a, b) => a.x - b.x || a.y - b.y);
      const v = solved.solution.nodeVoltages[net] ?? 0;
      if (pts.length >= 2) {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const bias = (biasIdx++ % 3 - 1) * 4;
          edges.push({
            key: `${net}-${i}`,
            net,
            path: manhattanPath(a.x, a.y, b.x, b.y, bias),
            voltage: v,
          });
        }
        const isGround = net === gndNet || pts.every((p) => p.y >= 135);
        const lowerPin = pts.find((p) => p.y > 70 && p.y < 130);
        const anchor = isGround
          ? pts[0]
          : lowerPin ?? pts.reduce((best, p) => (p.y < best.y ? p : best), pts[0]);
        netNodes.push({ net, x: anchor.x, y: anchor.y, v, below: isGround });
      }
    });

    return { nodes, edges, netNodes };
  }, [useDeclarative, solved.netlist.components, solved.solution.nodeVoltages, hintMap]);

  // Dynamic ELK orthogonal fallback for arbitrary Freestyle circuits
  useEffect(() => {
    if (
      useDeclarative ||
      spec.benchType.startsWith('optics_') ||
      spec.benchType.startsWith('sensor_') ||
      spec.benchType.startsWith('em_') ||
      spec.benchType === 'ac_rlc' ||
      spec.benchType === 'three_phase' ||
      spec.benchType === 'transformer' ||
      spec.benchType === 'dc_machine'
    ) {
      setElkNodes(null);
      setElkEdges(null);
      return;
    }

    let cancelled = false;
    const comps = solved.netlist.components;
    const netEdges: Array<{ id: string; sources: string[]; targets: string[]; net: NetId }> = [];
    const byNet = new Map<NetId, string[]>();

    for (const { component, nets } of comps) {
      for (const n of nets) {
        if (!n) continue;
        const list = byNet.get(n) ?? [];
        if (!list.includes(component.id)) list.push(component.id);
        byNet.set(n, list);
      }
    }

    let eid = 0;
    byNet.forEach((members, net) => {
      for (let i = 0; i < members.length - 1; i++) {
        netEdges.push({ id: `e${eid++}`, sources: [members[i]], targets: [members[i + 1]], net });
      }
    });

    elk
      .layout({
        id: 'root',
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'RIGHT',
          'elk.edgeRouting': 'ORTHOGONAL',
          'elk.spacing.nodeNode': '42',
          'elk.layered.spacing.nodeNodeBetweenLayers': '54',
        },
        children: comps.map((c) => ({ id: c.component.id, width: 64, height: 48 })),
        edges: netEdges.map((e) => ({ id: e.id, sources: e.sources, targets: e.targets })),
      })
      .then((res) => {
        if (cancelled) return;
        const laidNodes: NodeLayout[] = (res.children ?? []).map((child) => {
          const found = comps.find((c) => c.component.id === child.id)!;
          const cx = (child.x ?? 0) + (child.width ?? 64) / 2 + 24;
          const cy = (child.y ?? 0) + (child.height ?? 48) / 2 + 24;
          return {
            id: child.id,
            comp: found.component,
            nets: found.nets,
            x: cx,
            y: cy,
            orientation: 'H',
            label:
              found.component.kind === 'resistor'
                ? `${found.component.id} ${found.component.resistanceOhms}Ω`
                : found.component.kind === 'capacitor'
                  ? `${found.component.id} ${(found.component.capacitanceF * 1e6).toFixed(1)}μF`
                  : found.component.kind === 'inductor'
                    ? `${found.component.id} ${(found.component.inductanceH * 1e3).toFixed(1)}mH`
                    : found.component.kind === 'zener'
                      ? `${found.component.id} ${found.component.zenerVoltageV}V`
                      : found.component.id,
            pins: [
              { x: cx - 28, y: cy, net: found.nets[0] },
              { x: cx + 28, y: cy, net: found.nets[1] },
            ],
          };
        });

        const laidEdges: RoutedEdge[] = (res.edges ?? []).map((edge, i) => {
          const meta = netEdges[i];
          const sec = (edge as ElkExtendedEdge).sections?.[0];
          let d = '';
          if (sec) {
            const pts = [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint];
            d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x + 24} ${p.y + 24}`).join(' ');
          }
          return {
            key: edge.id,
            net: meta?.net ?? '',
            path: d,
            voltage: meta ? solved.solution.nodeVoltages[meta.net] ?? 0 : 0,
          };
        });

        setElkNodes(laidNodes);
        setElkEdges(laidEdges);
      })
      .catch(() => {
        // Fallback already safely covered cleanly
      });

    return () => {
      cancelled = true;
    };
  }, [useDeclarative, solved.netlist.components, solved.solution.nodeVoltages]);

  const nodes = declarativeGraph?.nodes ?? elkNodes ?? [];
  const edges = declarativeGraph?.edges ?? elkEdges ?? [];
  const netLabels = declarativeGraph?.netNodes ?? [];

  const filterColor =
    !optics.lampOn
      ? '#475569'
      : !optics.lensInstalled
        ? '#f8fafc'
        : WAVELENGTH_FILTERS.find((f) => f.id === optics.filterId)?.colorHex ?? '#3fe4ff';

  // Auto-fit ELK dynamic bounding box cleanly inside SVG canvas when not using fixed declarative hints
  let viewBox = '0 0 430 220';
  if (!useDeclarative && nodes.length > 0) {
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const minX = Math.min(...xs) - 55;
    const minY = Math.min(...ys) - 42;
    const w = Math.max(430, Math.max(...xs) - minX + 65);
    const h = Math.max(220, Math.max(...ys) - minY + 52);
    viewBox = `${minX.toFixed(0)} ${minY.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}`;
  }

  if (spec.benchType === 'ac_rlc') {
    const iPh = solvedAcRlc?.branchCurrents.AMM;
    const iMa = (iPh?.mag ?? 0) * 1000;
    const loopClosed = (iPh?.mag ?? 0) >= 1e-4;
    const stroke = loopClosed ? '#22d3ee' : '#64748b';
    return (
      <div
        style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }}
        data-testid="schematic-svg-container"
      >
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Closed Series RLC Loop */}
          <polyline points="62,138 62,54 368,54 368,138 62,138" fill="none" stroke={stroke} strokeWidth={2} />
          {/* AC Source */}
          <circle cx={62} cy={96} r={16} fill="#0f141c" stroke="#38bdf8" strokeWidth={2} />
          <text x={62} y={100} textAnchor="middle" fill="#38bdf8" fontSize={14} fontFamily="IBM Plex Mono, monospace">~</text>
          <text x={62} y={124} textAnchor="middle" fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            {acRlc.rmsV}V {acRlc.frequencyHz}Hz
          </text>
          {/* Ammeter */}
          <circle cx={125} cy={54} r={12} fill="#0f141c" stroke="#22e56b" strokeWidth={1.8} />
          <text x={125} y={58} textAnchor="middle" fill="#22e56b" fontSize={10} fontWeight="700" fontFamily="IBM Plex Mono, monospace">A</text>
          <text x={125} y={36} textAnchor="middle" fill="#22e56b" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            {iMa.toFixed(1)}mA
          </text>
          {/* R */}
          <rect x={170} y={44} width={44} height={20} fill="#0f141c" />
          <path d="M 170 54 L 175 46 L 182 62 L 189 46 L 196 62 L 203 46 L 210 62 L 214 54" fill="none" stroke="#fbbf24" strokeWidth={2} />
          <text x={192} y={36} textAnchor="middle" fill="#fbbf24" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">R {acRlc.rOhms}Ω</text>
          {/* L */}
          <rect x={242} y={44} width={48} height={20} fill="#0f141c" />
          <path d="M 242 54 A 6 6 0 0 1 254 54 A 6 6 0 0 1 266 54 A 6 6 0 0 1 278 54 A 6 6 0 0 1 290 54" fill="none" stroke="#22d3ee" strokeWidth={2} />
          <text x={266} y={36} textAnchor="middle" fill="#22d3ee" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            L {(acRlc.lHenries * 1000).toFixed(0)}mH
          </text>
          {/* C */}
          <rect x={316} y={42} width={22} height={24} fill="#0f141c" />
          <line x1={323} y1={43} x2={323} y2={65} stroke="#34d399" strokeWidth={2.4} />
          <line x1={331} y1={43} x2={331} y2={65} stroke="#34d399" strokeWidth={2.4} />
          <text x={327} y={36} textAnchor="middle" fill="#34d399" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            C {(acRlc.cFarads * 1e6).toFixed(2)}μF
          </text>
          <text x={215} y={162} textAnchor="middle" fill="#94a3b8" fontSize={10} fontFamily="IBM Plex Mono, monospace">
            ∠φ = {(iPh?.phaseDeg ?? 0).toFixed(1)}° · {loopClosed ? 'LOOP CLOSED' : 'LOOP OPEN'}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Complex AC Phasor Twin</span>
          <span>50/100/1k+ Hz MNA Solved</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'three_phase') {
    const res = solvedThreePhase;
    const isStar = threePhase.connection === 'STAR';
    return (
      <div
        style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }}
        data-testid="schematic-svg-container"
      >
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* 3 Supply Feed Lines (with open break gap if tripped) */}
          {[
            { y: 38, color: '#ef4444', label: 'R', open: threePhase.openLines.R, iMag: res?.iLineRA.mag ?? 0 },
            { y: 84, color: '#eab308', label: 'Y', open: threePhase.openLines.Y, iMag: res?.iLineYA.mag ?? 0 },
            { y: 130, color: '#3b82f6', label: 'B', open: threePhase.openLines.B, iMag: res?.iLineBA.mag ?? 0 },
          ].map((ln) => (
            <g key={ln.label}>
              <line x1={38} y1={ln.y} x2={98} y2={ln.y} stroke={ln.color} strokeWidth={2.2} />
              {ln.open ? (
                <line x1={100} y1={ln.y} x2={128} y2={ln.y - 12} stroke="#ff385c" strokeWidth={2.2} />
              ) : (
                <line x1={98} y1={ln.y} x2={132} y2={ln.y} stroke={ln.color} strokeWidth={2.2} />
              )}
              <line x1={132} y1={ln.y} x2={232} y2={ln.y} stroke={ln.open ? '#475569' : ln.color} strokeWidth={2} />
              <text x={24} y={ln.y + 4} fill={ln.color} fontSize={11} fontWeight="700" fontFamily="IBM Plex Mono, monospace">{ln.label}</text>
              <text x={178} y={ln.y - 6} fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                {ln.open ? 'OPEN (0.00A)' : `${ln.iMag.toFixed(2)} A`}
              </text>
            </g>
          ))}

          {/* Star vs Delta Load Diagram on Right */}
          {isStar ? (
            <g>
              <line x1={232} y1={38} x2={315} y2={84} stroke="#ef4444" strokeWidth={2.4} />
              <line x1={232} y1={84} x2={315} y2={84} stroke="#eab308" strokeWidth={2.4} />
              <line x1={232} y1={130} x2={315} y2={84} stroke="#3b82f6" strokeWidth={2.4} />
              <circle cx={315} cy={84} r={4.5} fill="#22e56b" />
              {/* Neutral return line */}
              <polyline
                points="315,84 345,84 345,160 38,160"
                fill="none"
                stroke={threePhase.neutralConnected && !threePhase.openLines.N ? '#94a3b8' : '#334155'}
                strokeDasharray={threePhase.neutralConnected && !threePhase.openLines.N ? '' : '4 4'}
                strokeWidth={1.8}
              />
              <text x={180} y={154} fill="#94a3b8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
                N: I_N = {(res?.iNeutralA.mag ?? 0).toFixed(2)} A ({threePhase.neutralConnected ? '4-Wire' : '3-Wire Floating'})
              </text>
            </g>
          ) : (
            <g>
              <polygon points="232,38 334,84 232,130" fill="none" stroke="#3fe4ff" strokeWidth={2.4} />
              <text x={265} y={88} fill="#3fe4ff" fontSize={12} fontWeight="700" fontFamily="IBM Plex Mono, monospace">Δ</text>
            </g>
          )}
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>3-Phase {threePhase.connection} Phasor Twin</span>
          <span>V_L/V_ph={(res?.lineToPhaseVoltageRatio ?? 0).toFixed(3)} · I_L/I_ph={(res?.lineToPhaseCurrentRatio ?? 0).toFixed(3)}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'transformer') {
    const res = solvedTransformer;
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Variac Source */}
          <circle cx={68} cy={92} r={18} fill="#0f141c" stroke="#f59e0b" strokeWidth={2} />
          <text x={68} y={96} textAnchor="middle" fill="#f59e0b" fontSize={14} fontFamily="IBM Plex Mono, monospace">~</text>
          <text x={68} y={125} textAnchor="middle" fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">V1 {(res?.v1V ?? 0).toFixed(0)}V</text>
          <polyline points="86,62 178,62" fill="none" stroke="#ef4444" strokeWidth={2} />
          <polyline points="86,122 178,122" fill="none" stroke="#64748b" strokeWidth={2} />
          {/* Primary & Secondary Inductors + Laminated Core Bars */}
          <path d="M 178 62 A 8 8 0 0 1 178 78 A 8 8 0 0 1 178 94 A 8 8 0 0 1 178 110 L 178 122" fill="none" stroke="#f59e0b" strokeWidth={2.2} />
          <line x1={206} y1={52} x2={206} y2={132} stroke="#94a3b8" strokeWidth={2.4} />
          <line x1={214} y1={52} x2={214} y2={132} stroke="#94a3b8" strokeWidth={2.4} />
          <path d="M 242 62 A 8 8 0 0 0 242 78 A 8 8 0 0 0 242 94 A 8 8 0 0 0 242 110 L 242 122" fill="none" stroke="#38bdf8" strokeWidth={2.2} />
          {/* Secondary Wires / OC / SC / Load */}
          <polyline points="242,62 344,62" fill="none" stroke="#38bdf8" strokeWidth={2} />
          <polyline points="242,122 344,122" fill="none" stroke="#64748b" strokeWidth={2} />
          {res?.mode === 'SC' && <line x1={344} y1={62} x2={344} y2={122} stroke="#fbbf24" strokeWidth={3} />}
          {res?.mode === 'LOAD' && (
            <path d="M 344 62 L 344 74 L 352 80 L 336 88 L 352 96 L 336 104 L 344 110 L 344 122" fill="none" stroke="#22e56b" strokeWidth={2.2} />
          )}
          <text x={358} y={96} fill="#38bdf8" fontSize={10} fontFamily="IBM Plex Mono, monospace">
            {res?.mode === 'SC' ? `SHORT (${(res?.i2A ?? 0).toFixed(1)}A)` : res?.mode === 'LOAD' ? `RL ${transformer.loadResistanceOhms}Ω` : `OPEN (${(res?.v2V ?? 0).toFixed(1)}V)`}
          </text>
          <text x={215} y={160} textAnchor="middle" fill="#cbd5e1" fontSize={10} fontFamily="IBM Plex Mono, monospace">
            Core W0={(res?.pCoreW ?? 0).toFixed(1)}W · Copper Wcu={(res?.pCopperW ?? 0).toFixed(1)}W · η={(res?.efficiencyPct ?? 0).toFixed(1)}%
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>230/115V T-Equivalent Core Model</span>
          <span>Mode: {transformer.mode}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'dc_machine') {
    const res = solvedDcMachine;
    const hazard = Boolean(res?.fieldRunawayWarning);
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Shunt DC Supply + Armature + Field Parallel Branches */}
          <polyline points="54,132 54,48 338,48 338,132 54,132" fill="none" stroke="#38bdf8" strokeWidth={2} />
          <line x1={212} y1={48} x2={212} y2={132} stroke="#fbbf24" strokeWidth={2} />
          <circle cx={54} cy={90} r={15} fill="#0f141c" stroke="#22e56b" strokeWidth={2} />
          <text x={54} y={94} textAnchor="middle" fill="#22e56b" fontSize={10} fontWeight="700" fontFamily="IBM Plex Mono, monospace">{dcMachine.mode === 'MOTOR' ? 'Vs' : 'Load'}</text>
          <text x={54} y={120} textAnchor="middle" fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            {dcMachine.mode === 'MOTOR' ? `${dcMachine.supplyVoltageV}V` : `${dcMachine.generatorLoadOhms}Ω`}
          </text>
          {/* Shunt Field Branch with Open Breaker Switch */}
          {dcMachine.fieldOpenFault ? (
            <line x1={212} y1={58} x2={228} y2={70} stroke="#ff385c" strokeWidth={2.5} />
          ) : (
            <path d="M 212 70 A 6 6 0 0 1 212 82 A 6 6 0 0 1 212 94 A 6 6 0 0 1 212 106" fill="none" stroke="#fbbf24" strokeWidth={2.2} />
          )}
          <text x={224} y={92} fill={dcMachine.fieldOpenFault ? '#ff7a93' : '#fbbf24'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            If={(res?.fieldCurrentA ?? 0).toFixed(2)}A
          </text>
          {/* Armature Circle */}
          <circle cx={338} cy={90} r={22} fill="#0f141c" stroke={hazard ? '#ff385c' : '#22e56b'} strokeWidth={2.4} />
          <text x={338} y={95} textAnchor="middle" fill={hazard ? '#ff385c' : '#22e56b'} fontSize={14} fontWeight="700" fontFamily="IBM Plex Mono, monospace">
            {dcMachine.mode === 'MOTOR' ? 'M' : 'G'}
          </text>
          <text x={215} y={162} textAnchor="middle" fill={hazard ? '#ff385c' : '#cbd5e1'} fontSize={10} fontFamily="IBM Plex Mono, monospace">
            N={(res?.speedRpm ?? 0).toFixed(0)} RPM · Ia={(res?.armatureCurrentA ?? 0).toFixed(1)}A · Eb={(res?.backEmfOrEgV ?? 0).toFixed(1)}V
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: hazard ? '#ff7a93' : 'var(--ink-mute)' }}>
          <span>DC Shunt {dcMachine.mode} Equivalent</span>
          <span>{hazard ? 'RUNAWAY HAZARD!' : 'Safe Active Excitation'}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'optics_microscope') {
    const isNewton = microscope.mode === 'newton';
    const med = OPTICAL_MEDIA[microscope.medium];
    const beta = solveWedgeFilm({
      wavelengthNm: microscope.wavelengthNm,
      wireThicknessUm: microscope.wireThicknessUm,
      plateLengthMm: microscope.plateLengthMm,
      medium: microscope.medium,
    }).fringeWidthMm;
    const rings = solveNewtonsRings({
      wavelengthNm: microscope.wavelengthNm,
      lensRadiusMm: microscope.lensRadiusMm,
      medium: microscope.medium,
    });
    const shiftPx = Math.max(-28, Math.min(28, (microscope.carriageMm - 20) * 5));
    const medColor = microscope.medium === 'water' ? '#38bdf8' : microscope.medium === 'oil' ? '#fbbf24' : '#94a3b8';

    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Sodium Lamp Box */}
          <rect x={28} y={66} width={58} height={36} rx={4} fill="#1e293b" stroke="#facc15" strokeWidth={1.8} />
          <text x={57} y={88} textAnchor="middle" fill="#facc15" fontSize={10} fontFamily="IBM Plex Mono, monospace">Na 589nm</text>
          {/* Collimated Horizontal Beam */}
          <line x1={86} y1={84} x2={215} y2={84} stroke="#facc15" strokeWidth={2.2} strokeDasharray="5 3" />
          {/* 45 deg Glass Plate Beam Splitter */}
          <line x1={194} y1={105} x2={236} y2={63} stroke="#38bdf8" strokeWidth={2.8} />
          <text x={246} y={70} fill="#38bdf8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">45° Plate</text>
          {/* Reflected Vertical Ray + Travelling Microscope Objective */}
          <line x1={215 + shiftPx * 0.4} y1={24} x2={215 + shiftPx * 0.4} y2={132} stroke="#fde047" strokeWidth={2} />
          <rect x={198 + shiftPx * 0.4} y={14} width={34} height={24} rx={3} fill="#0f172a" stroke="#e2e8f0" strokeWidth={1.6} />
          <text x={215 + shiftPx * 0.4} y={29} textAnchor="middle" fill="#e2e8f0" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">Scope</text>
          {/* Film Apparatus Base */}
          <rect x={148} y={136} width={134} height={14} rx={2} fill="#1e293b" stroke="#64748b" strokeWidth={1.5} />
          {isNewton ? (
            <path d="M 155 124 Q 215 144 275 124 Z" fill={medColor} fillOpacity={0.28} stroke={medColor} strokeWidth={1.8} />
          ) : (
            <polygon points="155,136 275,136 275,123" fill={medColor} fillOpacity={0.25} stroke={medColor} strokeWidth={1.8} />
          )}
          <text x={215} y={168} textAnchor="middle" fill="#cbd5e1" fontSize={10} fontFamily="IBM Plex Mono, monospace">
            {isNewton
              ? `D₂=${(rings.rings[1]?.diameterMm ?? 0).toFixed(2)}mm · R=${microscope.lensRadiusMm}mm · ${med.label}`
              : `β=${beta.toFixed(4)}mm · Wire=${microscope.wireThicknessUm.toFixed(1)}µm · ${med.label}`}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>{isNewton ? "Newton's Rings Interference Twin" : 'Air-Wedge Film Optics Twin'}</span>
          <span>x = {microscope.carriageMm.toFixed(2)} mm</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'optics_laser') {
    const beamHex = laser.wavelengthNm < 450 ? '#8b5cf6' : laser.wavelengthNm < 560 ? '#22c55e' : '#ef4444';
    if (laser.mode === 'diffraction') {
      const diff = solveDiffractionGrating({
        wavelengthNm: laser.wavelengthNm,
        linesPerMm: laser.linesPerMm,
        screenDistanceCm: laser.screenDistanceCm,
        screenHalfWidthCm: 22,
      });
      const firstOrd = diff.orders.find((o) => o.orderM === 1);
      const y1 = firstOrd?.screenYCm ?? 0;
      const gratingExitX = 163;
      const svgScalePerCm = 3.0; // Uniform 1:1 SVG cm scale from grating exit plane
      const scrX = gratingExitX + laser.screenDistanceCm * svgScalePerCm;
      const halfScreenPx = 22 * svgScalePerCm;
      return (
        <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
          <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
            <rect x={24} y={76} width={64} height={24} rx={3} fill="#0f172a" stroke={beamHex} strokeWidth={1.8} />
            <text x={56} y={92} textAnchor="middle" fill={beamHex} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">Laser</text>
            <line x1={88} y1={88} x2={155} y2={88} stroke={beamHex} strokeWidth={2.4} />
            <rect x={155} y={54} width={8} height={68} fill="#38bdf8" />
            <text x={159} y={46} textAnchor="middle" fill="#38bdf8" fontSize={9} fontFamily="IBM Plex Mono, monospace">{laser.linesPerMm} l/mm</text>
            <line x1={scrX} y1={88 - halfScreenPx} x2={scrX} y2={88 + halfScreenPx} stroke="#94a3b8" strokeWidth={3} />
            {diff.orders.map((o) => {
              const rad = (o.angleDeg * Math.PI) / 180;
              const dyScr = -o.screenYCm * svgScalePerCm;
              const hitsScreen = Math.abs(dyScr) <= halfScreenPx;
              if (hitsScreen) {
                const hitY = 88 + dyScr;
                return (
                  <g key={o.orderM}>
                    <line x1={gratingExitX} y1={88} x2={scrX} y2={hitY} stroke={beamHex} strokeWidth={o.orderM === 0 ? 2.4 : 1.3} opacity={0.9} />
                    <circle cx={scrX} cy={hitY} r={o.orderM === 0 ? 5.2 : 2.9} fill={o.orderM === 0 ? '#ffffff' : beamHex} stroke={beamHex} strokeWidth={o.orderM === 0 ? 1.8 : 0} />
                  </g>
                );
              }
              // Constant diffraction angle shoots past & behind screen without converging!
              const rayLen = 248;
              const endX = gratingExitX + Math.cos(rad) * rayLen;
              const endY = 88 - Math.sin(rad) * rayLen;
              return (
                <line
                  key={o.orderM}
                  x1={gratingExitX}
                  y1={88}
                  x2={endX}
                  y2={endY}
                  stroke={beamHex}
                  strokeWidth={1.1}
                  strokeDasharray="4 3"
                  opacity={0.55}
                />
              );
            })}
            <text x={215} y={172} textAnchor="middle" fill="#cbd5e1" fontSize={10} fontFamily="IBM Plex Mono, monospace">
              D={laser.screenDistanceCm}cm · m=±1 y₁=±{y1.toFixed(2)}cm {firstOrd?.onScreen ? '(on screen)' : '(off screen!)'}
            </text>
          </svg>
          <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
            <span>Diffraction Grating Geometry</span>
            <span>λ = {laser.wavelengthNm} nm</span>
          </div>
        </div>
      );
    }
    const fibre = solveOpticalFibreNA({
      n1Core: laser.n1Core,
      n2Cladding: laser.n2Cladding,
      screenDistanceMm: laser.fibreScreenMm,
    });
    const svgPxPerMm = 3.1; // True 1:1 SVG mm scale from fibre exit (174, 88) so cone angle theta_a stays invariant!
    const scrX = 174 + laser.fibreScreenMm * svgPxPerMm;
    const halfSpread = Math.min(62, (fibre.spotDiameterMm / 2) * svgPxPerMm);
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          <rect x={24} y={76} width={60} height={24} rx={3} fill="#0f172a" stroke={beamHex} strokeWidth={1.8} />
          <text x={54} y={92} textAnchor="middle" fill={beamHex} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">Source</text>
          <path d="M 84 88 C 120 62, 136 112, 174 88" fill="none" stroke={beamHex} strokeWidth={3.2} />
          <polygon points={`174,88 ${scrX},${88 - halfSpread} ${scrX},${88 + halfSpread}`} fill={beamHex} fillOpacity={0.22} stroke={beamHex} strokeWidth={1.6} />
          <line x1={scrX} y1={24} x2={scrX} y2={152} stroke="#94a3b8" strokeWidth={3} />
          <text x={215} y={170} textAnchor="middle" fill="#cbd5e1" fontSize={10} fontFamily="IBM Plex Mono, monospace">
            L={laser.fibreScreenMm}mm · Spot D={fibre.spotDiameterMm.toFixed(1)}mm · NA={fibre.measuredNA.toFixed(3)} · θₐ={fibre.acceptanceAngleDeg.toFixed(1)}°
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Optical Fibre Acceptance Cone</span>
          <span>n₁={laser.n1Core.toFixed(3)} / n₂={laser.n2Cladding.toFixed(3)}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'optics_planck') {
    const res = solvePlanckPhotocell({
      wavelengthNm: planck.wavelengthNm,
      retardingVoltsV: planck.retardingVoltsV,
      intensityMwCm2: planck.intensityMwCm2,
      powerOn: planck.powerOn,
      voltageDirection: planck.voltageDirection,
      lampIntensityPct: planck.lampIntensityPct,
      distanceCm: planck.distanceCm,
      filterInstalled: planck.filterInstalled,
      currentMultiplier: planck.currentMultiplier,
    });
    const filterHex =
      planck.wavelengthNm < 440
        ? '#8b5cf6'
        : planck.wavelengthNm < 500
          ? '#3b82f6'
          : planck.wavelengthNm < 560
            ? '#22c55e'
            : planck.wavelengthNm < 610
              ? '#eab308'
              : planck.wavelengthNm > 700
                ? '#991b1b'
                : '#ef4444';
    const beamHex = !planck.powerOn || planck.lampIntensityPct === 0
      ? '#334155'
      : !planck.filterInstalled
        ? '#fef3c7'
        : filterHex;
    const polStroke = planck.voltageDirection === 'reverse' ? '#38bdf8' : '#f59e0b';
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Lamp on Rail -> Removable Filter -> Photocell -> Amp K -> uA/V -> Reversing Potentiometer */}
          <rect x={16} y={56} width={44} height={32} rx={3} fill="#0f172a" stroke="#cbd5e1" strokeWidth={1.6} />
          <text x={38} y={76} textAnchor="middle" fill="#cbd5e1" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">d={planck.distanceCm}</text>
          <line x1={60} y1={72} x2={122} y2={72} stroke={beamHex} strokeWidth={2.4} opacity={planck.lampIntensityPct / 100 || 0.25} />
          {planck.filterInstalled && <rect x={82} y={48} width={9} height={48} rx={2} fill={filterHex} />}
          {/* Phototube */}
          <circle cx={148} cy={72} r={25} fill="rgba(15,23,42,0.8)" stroke="#64748b" strokeWidth={1.8} />
          <path d="M 160 55 A 18 18 0 0 1 160 89" fill="none" stroke="#c084fc" strokeWidth={2.5} />
          <line x1={134} y1={61} x2={134} y2={83} stroke="#38bdf8" strokeWidth={2.2} />
          {/* Amplifier Triangle K + uA/V Meters */}
          <line x1={173} y1={72} x2={208} y2={72} stroke={polStroke} strokeWidth={1.8} />
          <polygon points="208,56 208,88 238,72" fill="#0f141c" stroke="#cbd5e1" strokeWidth={1.6} />
          <text x={218} y={76} fill="#cbd5e1" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">K</text>
          <polyline points="238,72 346,72 346,136 134,136 134,83" fill="none" stroke={res.isNullPoint ? '#22e56b' : polStroke} strokeWidth={1.8} />
          <circle cx={278} cy={72} r={12} fill="#0f141c" stroke={res.isNullPoint ? '#22e56b' : '#ff3b1f'} strokeWidth={1.8} />
          <text x={278} y={76} textAnchor="middle" fill={res.isNullPoint ? '#22e56b' : '#ff3b1f'} fontSize={8.5} fontWeight="700" fontFamily="IBM Plex Mono, monospace">
            {planck.displayMode === 'VOLTAGE' ? 'V' : 'μA'}
          </text>
          <rect x={212} y={125} width={68} height={20} rx={3} fill="#0f141c" stroke={polStroke} strokeWidth={1.5} />
          <text x={246} y={139} textAnchor="middle" fill={polStroke} fontSize={9} fontFamily="IBM Plex Mono, monospace">
            {planck.voltageDirection === 'reverse' ? '-' : '+'}{planck.retardingVoltsV.toFixed(2)}V
          </text>
          <text x={320} y={128} fill={polStroke} fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
            ×{planck.currentMultiplier}
          </text>
          <text x={215} y={168} textAnchor="middle" fill={res.isNullPoint ? '#22e56b' : '#cbd5e1'} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            {!planck.powerOn ? 'POWER OFF' : !planck.filterInstalled ? 'No Filter (Broadband)' : `${planck.wavelengthNm}nm · I=${res.photocurrentUa.toFixed(3)}μA`} {res.isNullPoint ? '· NULL' : ''}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>LEAI-50 / PC-101 Instrument Schematic</span>
          <span>Dir: {planck.voltageDirection === 'reverse' ? '(-) Retard' : '(+) Accel'}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'sensor_pt100') {
    const res = solvePt100({
      bathTempC: pt100.bathTempC,
      twoWireLeadOhms: pt100.twoWireFault ? 1.5 : 0,
      bridgeBalanceOhms: pt100.bridgeBalanceOhms,
    });
    const needleAngle = Math.max(-36, Math.min(36, res.bridgeVoltageMv * 0.45));
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Wheatstone Bridge Diamond: Top (215,28), Left (115,84), Bottom (215,140), Right (315,84) */}
          <polygon points="215,28 315,84 215,140 115,84" fill="none" stroke="#38bdf8" strokeWidth={1.8} />
          <line x1={115} y1={84} x2={315} y2={84} stroke={res.isBridgeBalanced ? '#22e56b' : '#f59e0b'} strokeWidth={1.6} strokeDasharray="3 2" />
          <circle cx={215} cy={84} r={16} fill="#0f141c" stroke={res.isBridgeBalanced ? '#22e56b' : '#f59e0b'} strokeWidth={2} />
          <line
            x1={215}
            y1={84}
            x2={215 + Math.sin((needleAngle * Math.PI) / 180) * 12}
            y2={84 - Math.cos((needleAngle * Math.PI) / 180) * 12}
            stroke={res.isBridgeBalanced ? '#22e56b' : '#fbbf24'}
            strokeWidth={2.2}
          />
          <text x={152} y={50} textAnchor="end" fill="#94a3b8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">R1=100Ω</text>
          <text x={280} y={50} fill="#94a3b8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">R2=100Ω</text>
          <text x={152} y={122} textAnchor="end" fill="#fbbf24" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            Pt100={res.measuredResistanceOhms.toFixed(2)}Ω
          </text>
          <text x={280} y={122} fill="#38bdf8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">
            R_bal={pt100.bridgeBalanceOhms.toFixed(2)}Ω
          </text>
          <text x={215} y={168} textAnchor="middle" fill={res.isBridgeBalanced ? '#22e56b' : '#cbd5e1'} fontSize={10} fontFamily="IBM Plex Mono, monospace">
            T={pt100.bathTempC.toFixed(1)}°C · ΔV={res.bridgeVoltageMv.toFixed(2)}mV · {pt100.twoWireFault ? '2-Wire Lead Error' : '3-Wire Compensated'}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Pt100 Callendar-Van Dusen Bridge</span>
          <span>{res.isBridgeBalanced ? 'NULL BALANCED' : 'UNBALANCED'}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'sensor_hall') {
    const res = solveHallEffect({
      sampleId: hall.sampleId,
      coilCurrentA: hall.coilCurrentA,
      sampleCurrentMa: hall.sampleCurrentMa,
      probeOffsetMm: hall.probeOffsetMm,
    });
    const posPole = hall.coilCurrentA >= 0;
    const vhCol = res.hallVoltageMv >= 0 ? '#22e56b' : '#f59e0b';
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Top & Bottom Pole Labels */}
          <rect x={140} y={16} width={150} height={20} rx={3} fill="#1e293b" stroke={posPole ? '#ef4444' : '#38bdf8'} strokeWidth={1.6} />
          <text x={215} y={30} textAnchor="middle" fill={posPole ? '#fca5a5' : '#7dd3fc'} fontSize={10} fontFamily="IBM Plex Mono, monospace">
            {posPole ? 'N POLE (+B Down)' : 'S POLE (-B Up)'}
          </text>
          {/* Ge Hall Slab */}
          <rect x={125} y={62} width={180} height={46} rx={3} fill="#0f172a" stroke={vhCol} strokeWidth={2} />
          <text x={215} y={89} textAnchor="middle" fill={vhCol} fontSize={10.5} fontWeight="700" fontFamily="IBM Plex Mono, monospace">
            {res.sample.label} · {res.sample.carrierType}
          </text>
          {/* Crystal Current I_x */}
          <line x1={65} y1={85} x2={125} y2={85} stroke="#38bdf8" strokeWidth={2} />
          <line x1={305} y1={85} x2={365} y2={85} stroke="#38bdf8" strokeWidth={2} />
          <text x={85} y={76} textAnchor="middle" fill="#38bdf8" fontSize={9} fontFamily="IBM Plex Mono, monospace">Ix={hall.sampleCurrentMa.toFixed(1)}mA</text>
          {/* Transverse Hall Voltage Tap +V_H */}
          <polyline points="215,62 215,44 345,44 345,126 215,126 215,108" fill="none" stroke={vhCol} strokeWidth={1.7} />
          <rect x={312} y={70} width={66} height={24} rx={3} fill="#0f141c" stroke={vhCol} strokeWidth={1.6} />
          <text x={345} y={86} textAnchor="middle" fill={vhCol} fontSize={9.5} fontWeight="700" fontFamily="IBM Plex Mono, monospace">
            {res.hallVoltageMv >= 0 ? '+' : ''}{res.hallVoltageMv.toFixed(1)}mV
          </text>
          <text x={215} y={168} textAnchor="middle" fill="#cbd5e1" fontSize={10} fontFamily="IBM Plex Mono, monospace">
            B={res.effectiveFieldGauss.toFixed(0)}G · Offset={hall.probeOffsetMm}mm · V_H = R_H·I_x·B/t
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>Lorentz Force Hall Probe</span>
          <span>Sign: {res.dominantCarrierSign}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'sensor_ultrasonic') {
    const res = solveUltrasonic({
      reflectorCm: ultrasonic.reflectorCm,
      ambientTempC: ultrasonic.ambientTempC,
      carrierKhz: ultrasonic.carrierKhz,
      reflectorAngleDeg: ultrasonic.reflectorAngleDeg,
    });
    const trolleyX = 110 + ((ultrasonic.reflectorCm - 2) / 198) * 250;
    const tiltRad = (ultrasonic.reflectorAngleDeg * Math.PI) / 180;
    const dx = Math.sin(tiltRad) * 26;
    const dy = Math.cos(tiltRad) * 26;
    const waveCol = res.echoDetected ? '#3fe4ff' : '#f97316';
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          <rect x={34} y={64} width={44} height={42} rx={3} fill="#0f172a" stroke="#38bdf8" strokeWidth={1.8} />
          <text x={56} y={89} textAnchor="middle" fill="#38bdf8" fontSize={9.5} fontFamily="IBM Plex Mono, monospace">TX/RX</text>
          {/* Millimeter Ruler Baseline */}
          <line x1={78} y1={134} x2={382} y2={134} stroke="#475569" strokeWidth={2.5} />
          {/* Acoustic Beams */}
          <line x1={78} y1={76} x2={trolleyX} y2={85} stroke={waveCol} strokeWidth={1.8} strokeDasharray="5 3" />
          <line x1={trolleyX} y1={85} x2={78} y2={95} stroke={res.echoDetected ? '#22e56b' : '#f87171'} strokeWidth={1.5} strokeDasharray="3 3" opacity={res.echoDetected ? 0.9 : 0.35} />
          {/* Tilted Reflector Plate */}
          <line x1={trolleyX - dx} y1={85 - dy} x2={trolleyX + dx} y2={85 + dy} stroke="#fbbf24" strokeWidth={4} />
          <text x={215} y={168} textAnchor="middle" fill="#cbd5e1" fontSize={10} fontFamily="IBM Plex Mono, monospace">
            d={ultrasonic.reflectorCm.toFixed(1)}cm · TOF={res.tofUs.toFixed(0)}μs · c({ultrasonic.ambientTempC}°C)={res.speedOfSoundMs.toFixed(1)}m/s
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>40 kHz Acoustic Time-of-Flight</span>
          <span>{res.echoDetected ? 'ECHO LOCKED' : 'ECHO LOST'}</span>
        </div>
      </div>
    );
  }

  if (spec.benchType === 'em_sem' || spec.benchType === 'em_tem') {
    const isTem = electronScope.scope === 'TEM';
    const sol = solveElectronMicroscope(electronScope);
    const sharp = Math.abs(sol.defocusDeltaPct) <= 2.5 && sol.astigmatismError <= 2.0;
    const beamCol = isTem ? '#4ade80' : '#3fe4ff';
    return (
      <div style={{ border: '1px solid var(--rule-soft)', borderRadius: 4, background: '#06080c', overflow: 'hidden' }} data-testid="schematic-svg-container">
        <svg viewBox="0 0 430 182" width="100%" height="182" style={{ display: 'block', background: '#070a0f' }} data-testid="schematic-svg">
          {/* Horizontal Electron Column Ray Diagram: Gun -> Condenser -> Objective -> Stage -> Detector/Screen */}
          <rect x={24} y={66} width={48} height={36} rx={3} fill="#0f172a" stroke={beamCol} strokeWidth={1.8} />
          <text x={48} y={88} textAnchor="middle" fill={beamCol} fontSize={9.5} fontFamily="IBM Plex Mono, monospace">{electronScope.beamKv}kV</text>

          {/* Lenses as vertical double-convex ovals */}
          <ellipse cx={125} cy={84} rx={7} ry={26} fill="rgba(56,189,248,0.16)" stroke="#d97706" strokeWidth={1.8} />
          <text x={125} y={48} textAnchor="middle" fill="#94a3b8" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">Condenser</text>

          <ellipse cx={210} cy={84} rx={7} ry={30} fill="rgba(56,189,248,0.16)" stroke="#d97706" strokeWidth={1.8} />
          <text x={210} y={44} textAnchor="middle" fill="#94a3b8" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">Obj Lens</text>

          {/* Electron Ray Envelope propagating left-to-right cleanly even when overfocused */}
          {(() => {
            const waistX = Math.max(235, Math.min(350, 290 + sol.defocusDeltaPct * 1.1));
            const spreadHalf =
              waistX < 290
                ? Math.max(1.5, Math.min(20, (290 - waistX) * 0.45))
                : Math.max(1.5, Math.min(20, 24 * ((waistX - 290) / Math.max(1, waistX - 210))));
            const crossX = Math.min(290, waistX);
            const endYTop = waistX <= 290 ? 84 - spreadHalf : 84 - spreadHalf;
            const endYBot = waistX <= 290 ? 84 + spreadHalf : 84 + spreadHalf;
            return (
              <g>
                <polygon
                  points={`72,84 125,64 210,60 290,${endYTop} 290,${endYBot} 210,108 125,104`}
                  fill={beamCol}
                  fillOpacity={0.14}
                />
                {waistX < 290 ? (
                  <>
                    <polyline points={`72,84 125,64 210,60 ${crossX},84 290,${endYTop}`} fill="none" stroke={beamCol} strokeWidth={1.7} />
                    <polyline points={`72,84 125,104 210,108 ${crossX},84 290,${endYBot}`} fill="none" stroke={beamCol} strokeWidth={1.7} />
                  </>
                ) : (
                  <>
                    <polyline points={`72,84 125,64 210,60 290,${endYTop}`} fill="none" stroke={beamCol} strokeWidth={1.7} />
                    <polyline points={`72,84 125,104 210,108 290,${endYBot}`} fill="none" stroke={beamCol} strokeWidth={1.7} />
                    <line x1={290} y1={endYTop} x2={waistX} y2={84} stroke={beamCol} strokeWidth={1} strokeDasharray="2 2" opacity={0.45} />
                    <line x1={290} y1={endYBot} x2={waistX} y2={84} stroke={beamCol} strokeWidth={1} strokeDasharray="2 2" opacity={0.45} />
                  </>
                )}
              </g>
            );
          })()}

          {/* Specimen Plane */}
          <line x1={290} y1={52} x2={290} y2={116} stroke="#facc15" strokeWidth={3} />
          <text x={290} y={132} textAnchor="middle" fill="#facc15" fontSize={9} fontFamily="IBM Plex Mono, monospace">Sample</text>

          {/* TEM Phosphor / SAED Rings vs SEM Detector */}
          {isTem ? (
            <g>
              <line x1={290} y1={84} x2={375} y2={84} stroke="#4ade80" strokeWidth={1.8} />
              {electronScope.temMode === 'SAED' && (
                <>
                  <line x1={290} y1={84} x2={375} y2={56} stroke="#4ade80" strokeWidth={1.4} strokeDasharray="3 2" />
                  <line x1={290} y1={84} x2={375} y2={112} stroke="#4ade80" strokeWidth={1.4} strokeDasharray="3 2" />
                </>
              )}
              <line x1={375} y1={44} x2={375} y2={124} stroke="#22e56b" strokeWidth={3} />
              <text x={375} y={138} textAnchor="middle" fill="#22e56b" fontSize={8.5} fontFamily="IBM Plex Mono, monospace">
                {electronScope.temMode === 'SAED' ? `L=${electronScope.cameraLengthMm}mm` : 'Screen'}
              </text>
            </g>
          ) : (
            <g>
              <line x1={290} y1={78} x2={352} y2={52} stroke="#f59e0b" strokeWidth={1.8} strokeDasharray="4 2" />
              <rect x={346} y={38} width={54} height={24} rx={3} fill="#0f141c" stroke="#f59e0b" strokeWidth={1.6} />
              <text x={373} y={54} textAnchor="middle" fill="#f59e0b" fontSize={9} fontFamily="IBM Plex Mono, monospace">{electronScope.detectorMode} Det</text>
            </g>
          )}

          <text x={215} y={168} textAnchor="middle" fill={sharp ? '#22e56b' : '#cbd5e1'} fontSize={10} fontFamily="IBM Plex Mono, monospace">
            λₑ={sol.wavelengthPm.toFixed(2)}pm · Res={sol.effResolutionNm.toFixed(1)}nm · {sharp ? 'SHARP CROSSOVER' : `Defocus Δ=${sol.defocusDeltaPct.toFixed(1)}%`}
          </text>
        </svg>
        <div className="mono" style={{ padding: '4px 9px', borderTop: '1px solid var(--rule-soft)', background: '#080b10', display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-mute)' }}>
          <span>{isTem ? 'TEM Column Optics & SAED' : 'SEM Primary Electron Column'}</span>
          <span>Ap {electronScope.apertureUm}µm · {electronScope.magnification}×</span>
        </div>
      </div>
    );
  }

  if (spec.benchType.startsWith('mech_')) {
    return <MechanicsSchematicTwin />;
  }

  return (
    <div
      style={{
        border: '1px solid var(--rule-soft)',
        borderRadius: 4,
        background: '#06080c',
        overflow: 'hidden',
      }}
      data-testid="schematic-svg-container"
    >
      <svg
        viewBox={viewBox}
        width="100%"
        height="182"
        style={{ display: 'block', background: '#070a0f' }}
        data-testid="schematic-svg"
      >
        <defs>
          <pattern id="sch-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect x="-500" y="-500" width="2000" height="2000" fill="url(#sch-grid)" />

        {/* Live copper/cyan schematic wires derived strictly from MNA NetIds */}
        {edges.map((e) => (
          <path
            key={e.key}
            d={e.path}
            fill="none"
            stroke={Math.abs(e.voltage) > 0.25 ? '#22d3ee' : '#64748b'}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid={`sch-wire-${e.net}`}
          />
        ))}

        {/* Solder junction dots */}
        {netLabels.map((nl) => (
          <g key={nl.net}>
            <circle cx={nl.x} cy={nl.y} r={3} fill="#3fe4ff" />
            <text
              x={nl.x}
              y={nl.below ? nl.y + 13 : nl.y - 7}
              textAnchor="middle"
              fill={Math.abs(nl.v) < 0.01 ? '#94a3b8' : '#22e56b'}
              fontSize={9}
              fontFamily="IBM Plex Mono, monospace"
              stroke="#070a0f"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {formatVoltage(nl.v)}
            </text>
          </g>
        ))}

        {/* Component Symbols */}
        {nodes.map((node) => (
          <ComponentSymbol
            key={node.id}
            node={node}
            hovered={hoveredId === node.id}
            opticalColor={filterColor}
            branchCurrentA={solved.solution.branchCurrents[node.id]}
            onHover={setHoveredId}
          />
        ))}
      </svg>

      <div
        className="mono"
        style={{
          padding: '4px 9px',
          borderTop: '1px solid var(--rule-soft)',
          background: '#080b10',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 10,
          color: 'var(--ink-mute)',
        }}
      >
        <span>{useDeclarative ? 'Synced Schematic Twin' : 'Freestyle ELK Orthogonal Layout'}</span>
        <span>{edges.length} net traces · hover symbol to inspect</span>
      </div>
    </div>
  );
}
