import { useEffect, useMemo, useState } from 'react';
import ELK, { type ElkExtendedEdge } from 'elkjs/lib/elk.bundled.js';
import type { CircuitComponent, NetId } from '@techne/engine';
import { WAVELENGTH_FILTERS } from '../data/experiments.js';
import { useLab } from '../store/labStore.js';

interface NodeLayout {
  id: string;
  comp: CircuitComponent;
  nets: NetId[];
  x: number;
  y: number;
  orientation: 'H' | 'V';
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
  const { comp, x, y, orientation, label } = node;
  const rot = orientation === 'V' ? 90 : 0;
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
    const nodes: NodeLayout[] = solved.netlist.components.map(({ component, nets }) => {
      const h = hintMap.get(component.id)!;
      const orientation = h.orientation ?? 'H';
      const pins =
        orientation === 'V'
          ? [
              { x: h.x, y: h.y - 28, net: nets[0] },
              { x: h.x, y: h.y + 28, net: nets[1] },
            ]
          : [
              { x: h.x - 28, y: h.y, net: nets[0] },
              { x: h.x + 28, y: h.y, net: nets[1] },
            ];
      const valLabel =
        component.kind === 'resistor'
          ? `${component.id} ${component.resistanceOhms >= 1000 ? `${(component.resistanceOhms / 1000).toFixed(1)}k` : `${component.resistanceOhms}Ω`}`
          : h.label ?? component.id;
      return { id: component.id, comp: component, nets, x: h.x, y: h.y, orientation, label: valLabel, pins };
    });

    // Group pins by NetId and create orthogonal spanning tree per net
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
    const netNodes: Array<{ net: NetId; x: number; y: number; v: number }> = [];
    let biasIdx = 0;

    byNet.forEach((pts, net) => {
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
        netNodes.push({ net, x: pts[0].x, y: pts[0].y, v });
      }
    });

    return { nodes, edges, netNodes };
  }, [useDeclarative, solved.netlist.components, solved.solution.nodeVoltages, hintMap]);

  // Dynamic ELK orthogonal fallback for arbitrary Freestyle circuits
  useEffect(() => {
    if (
      useDeclarative ||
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
              y={nl.y - 7}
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
