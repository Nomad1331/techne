import { useState } from 'react';
import { Crosshair, Plus, Trash2, X } from 'lucide-react';
import type { CircuitComponent } from '@techne/engine';
import { useLab, type PlacingPartDraft } from '../store/labStore.js';

type PartKind = PlacingPartDraft['kind'];

const PART_TYPES: Array<{ kind: PartKind; label: string; pins: 2 | 3; defaultVal: number; unit: string }> = [
  { kind: 'resistor', label: 'Resistor', pins: 2, defaultVal: 1000, unit: 'Ω' },
  { kind: 'capacitor', label: 'Capacitor', pins: 2, defaultVal: 10, unit: 'μF' },
  { kind: 'inductor', label: 'Inductor', pins: 2, defaultVal: 10, unit: 'mH' },
  { kind: 'diode', label: 'PN Diode', pins: 2, defaultVal: 0, unit: '' },
  { kind: 'zener', label: 'Zener Diode', pins: 2, defaultVal: 5.1, unit: 'V' },
  { kind: 'bjt_npn', label: 'NPN BJT', pins: 3, defaultVal: 100, unit: 'β' },
  { kind: 'mosfet_n', label: 'NMOSFET', pins: 3, defaultVal: 1.5, unit: 'Vth' },
  { kind: 'switch', label: 'Switch', pins: 2, defaultVal: 1, unit: '' },
];

const E12_RESISTORS = [
  { label: '100Ω', val: 100 },
  { label: '220Ω', val: 220 },
  { label: '330Ω', val: 330 },
  { label: '470Ω', val: 470 },
  { label: '680Ω', val: 680 },
  { label: '1kΩ', val: 1000 },
  { label: '2.2kΩ', val: 2200 },
  { label: '4.7kΩ', val: 4700 },
  { label: '10kΩ', val: 10000 },
];

function describeComp(c: CircuitComponent): string {
  switch (c.kind) {
    case 'resistor':
      return `${c.resistanceOhms >= 1000 ? `${(c.resistanceOhms / 1000).toFixed(2).replace(/\.00$/, '')} kΩ` : `${c.resistanceOhms} Ω`}`;
    case 'capacitor':
      return `${(c.capacitanceF * 1e6).toFixed(2)} μF`;
    case 'inductor':
      return `${(c.inductanceH * 1e3).toFixed(1)} mH`;
    case 'zener':
      return `Vz=${c.zenerVoltageV}V`;
    case 'switch':
      return c.closed ? 'CLOSED' : 'OPEN';
    case 'bjt_npn':
      return `NPN β=${c.betaF ?? 100}`;
    case 'mosfet_n':
      return `NMOS Vth=${c.thresholdV ?? 1.5}V`;
    default:
      return c.kind.toUpperCase();
  }
}

export function PartsTray() {
  const {
    spec,
    components,
    wires,
    placingPart,
    selectedComponentId,
    setSelectedComponentId,
    setHoveredId,
    startPlacingPart,
    addComponent,
    updateComponentValue,
    toggleSwitchComponent,
    removeComponent,
    addWire,
    removeWire,
  } = useLab();

  const [kind, setKind] = useState<PartKind>('resistor');
  const [val, setVal] = useState<number>(1000);
  const [pinA, setPinA] = useState('B30');
  const [pinB, setPinB] = useState('B38');
  const [pinC, setPinC] = useState('D34');
  const [nextColSeed, setNextColSeed] = useState(30);

  const [wireFrom, setWireFrom] = useState('A30');
  const [wireTo, setWireTo] = useState('TOP+:10');

  const meta = PART_TYPES.find((p) => p.kind === kind)!;
  const selectedComp = components.find((c) => c.id === selectedComponentId) ?? null;

  const handleSelectKind = (next: PartKind) => {
    setKind(next);
    const found = PART_TYPES.find((p) => p.kind === next)!;
    setVal(found.defaultVal);
  };

  const handleQuickAdd = () => {
    const a = pinA.trim().toUpperCase();
    const b = pinB.trim().toUpperCase();
    const c = pinC.trim().toUpperCase();
    const idPrefix: Record<PartKind, string> = {
      resistor: 'R',
      capacitor: 'C',
      inductor: 'L',
      diode: 'D',
      zener: 'DZ',
      bjt_npn: 'Q',
      mosfet_n: 'M',
      switch: 'SW',
    };
    const id = `${idPrefix[kind]}${components.length + 1}_${nextColSeed}`;

    let comp: CircuitComponent;
    switch (kind) {
      case 'resistor':
        comp = { id, kind: 'resistor', pins: [a, b], resistanceOhms: Math.max(1, val) };
        break;
      case 'capacitor':
        comp = { id, kind: 'capacitor', pins: [a, b], capacitanceF: Math.max(1e-12, val * 1e-6) };
        break;
      case 'inductor':
        comp = { id, kind: 'inductor', pins: [a, b], inductanceH: Math.max(1e-9, val * 1e-3) };
        break;
      case 'diode':
        comp = { id, kind: 'diode', pins: [a, b] };
        break;
      case 'zener':
        comp = { id, kind: 'zener', pins: [a, b], zenerVoltageV: Math.max(1.8, val), zenerResistanceOhms: 5 };
        break;
      case 'bjt_npn':
        comp = { id, kind: 'bjt_npn', pins: [a, b, c], betaF: 100 };
        break;
      case 'mosfet_n':
        comp = { id, kind: 'mosfet_n', pins: [a, b, c], thresholdV: 1.5, kN: 0.02 };
        break;
      case 'switch':
        comp = { id, kind: 'switch', pins: [a, b], closed: true };
        break;
    }

    addComponent(comp);
    // Advance free holes automatically so multiple drops never stack on identical holes
    const nxt = nextColSeed + 6 > 55 ? 12 : nextColSeed + 6;
    setNextColSeed(nxt);
    setPinA(`B${nxt}`);
    setPinB(`B${nxt + 6}`);
    setPinC(`D${nxt + 3}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {spec.benchType === 'breadboard' && (
        <>
          {/* 1. Custom Component Palette */}
          <div
            style={{
              border: '1px solid var(--rule-soft)',
              borderRadius: 4,
              background: 'var(--bg-inset)',
              padding: 9,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
            data-testid="parts-builder"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="mono" style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--trace)' }}>
                ADD CUSTOM COMPONENT (FREE BUILD)
              </span>
              {placingPart && (
                <button
                  type="button"
                  className="btn btn-danger mono"
                  style={{ padding: '2px 7px', fontSize: 10 }}
                  onClick={() => startPlacingPart(null)}
                >
                  <X size={11} /> Cancel 3D Pick ({placingPart.pinsPicked.length}/
                  {placingPart.kind === 'bjt_npn' || placingPart.kind === 'mosfet_n' ? 3 : 2})
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {PART_TYPES.map((pt) => (
                <button
                  key={pt.kind}
                  type="button"
                  className="btn mono"
                  data-testid={`pick-kind-${pt.kind}`}
                  style={{
                    padding: '3px 7px',
                    fontSize: 10.5,
                    borderColor: kind === pt.kind ? 'var(--trace)' : 'var(--rule)',
                    background: kind === pt.kind ? 'rgba(63,228,255,0.14)' : 'var(--bg-elevated)',
                    color: kind === pt.kind ? 'var(--trace)' : 'var(--ink-dim)',
                  }}
                  onClick={() => handleSelectKind(pt.kind)}
                >
                  {pt.label}
                </button>
              ))}
            </div>

            {kind === 'resistor' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                {E12_RESISTORS.map((preset) => (
                  <button
                    key={preset.val}
                    type="button"
                    className="btn mono"
                    style={{
                      padding: '2px 6px',
                      fontSize: 10,
                      borderColor: val === preset.val ? 'var(--led-green)' : 'var(--rule-soft)',
                      color: val === preset.val ? 'var(--led-green)' : 'var(--ink-dim)',
                    }}
                    onClick={() => setVal(preset.val)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              {meta.unit && (
                <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--ink-dim)' }}>
                  <span>Value ({meta.unit}):</span>
                  <input
                    type="number"
                    min={0.1}
                    step={kind === 'resistor' ? 10 : 0.1}
                    value={val}
                    data-testid="custom-part-value"
                    onChange={(e) => setVal(Number(e.target.value))}
                    className="exp-select mono"
                    style={{ width: 78, padding: '3px 6px' }}
                  />
                </label>
              )}

              <input
                value={pinA}
                onChange={(e) => setPinA(e.target.value)}
                className="exp-select mono"
                style={{ width: 56, padding: '3px 6px' }}
                title={meta.pins === 3 ? 'Collector / Drain' : 'Pin 1 / Anode'}
              />
              <input
                value={pinB}
                onChange={(e) => setPinB(e.target.value)}
                className="exp-select mono"
                style={{ width: 56, padding: '3px 6px' }}
                title={meta.pins === 3 ? 'Base / Gate' : 'Pin 2 / Cathode'}
              />
              {meta.pins === 3 && (
                <input
                  value={pinC}
                  onChange={(e) => setPinC(e.target.value)}
                  className="exp-select mono"
                  style={{ width: 56, padding: '3px 6px' }}
                  title="Emitter / Source"
                />
              )}

              <button
                type="button"
                className="btn btn-primary mono"
                style={{ padding: '4px 8px', fontSize: 10.5 }}
                data-testid="add-component-btn"
                onClick={handleQuickAdd}
              >
                <Plus size={12} /> Place
              </button>

              <button
                type="button"
                className="btn mono"
                style={{
                  padding: '4px 8px',
                  fontSize: 10.5,
                  borderColor: placingPart ? 'var(--led-green)' : 'var(--rule)',
                  color: placingPart ? 'var(--led-green)' : 'var(--ink)',
                }}
                data-testid="place-on-3d-btn"
                onClick={() => startPlacingPart({ kind, value: val })}
              >
                <Crosshair size={12} /> Click 3D Holes
              </button>
            </div>
          </div>

          {/* 2. Placed Components & Value Inspector */}
          <div
            style={{
              border: '1px solid var(--rule-soft)',
              borderRadius: 4,
              background: 'var(--bg-inset)',
              padding: 9,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-mute)' }}>
              PLACED COMPONENTS ({components.length}) — click to inspect, edit value, or delete
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {components.map((c) => {
                const isSel = c.id === selectedComponentId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className="btn mono"
                    data-testid={`placed-part-${c.id}`}
                    style={{
                      padding: '3px 7px',
                      fontSize: 10.5,
                      borderColor: isSel ? 'var(--trace)' : 'var(--rule)',
                      background: isSel ? 'rgba(63,228,255,0.12)' : 'var(--bg-elevated)',
                    }}
                    onMouseEnter={() => setHoveredId(c.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => setSelectedComponentId(isSel ? null : c.id)}
                  >
                    <strong>{c.id}</strong>
                    <span style={{ color: 'var(--ink-dim)' }}>{describeComp(c)}</span>
                    <span style={{ color: 'var(--ink-mute)' }}>[{c.pins.join('·')}]</span>
                  </button>
                );
              })}
            </div>

            {selectedComp && (
              <div
                style={{
                  marginTop: 4,
                  paddingTop: 6,
                  borderTop: '1px solid var(--rule-soft)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
                data-testid="component-inspector"
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--trace)' }}>
                    Edit {selectedComp.id}:
                  </span>
                  {(selectedComp.kind === 'resistor' ||
                    selectedComp.kind === 'capacitor' ||
                    selectedComp.kind === 'inductor' ||
                    selectedComp.kind === 'zener') && (
                    <input
                      type="number"
                      className="exp-select mono"
                      style={{ width: 92, padding: '3px 6px' }}
                      data-testid="inspector-value-input"
                      value={
                        selectedComp.kind === 'resistor'
                          ? selectedComp.resistanceOhms
                          : selectedComp.kind === 'capacitor'
                            ? Number((selectedComp.capacitanceF * 1e6).toFixed(3))
                            : selectedComp.kind === 'inductor'
                              ? Number((selectedComp.inductanceH * 1e3).toFixed(3))
                              : selectedComp.zenerVoltageV
                      }
                      onChange={(e) => updateComponentValue(selectedComp.id, Number(e.target.value))}
                    />
                  )}
                  {selectedComp.kind === 'switch' && (
                    <button
                      type="button"
                      className="btn mono"
                      style={{ fontSize: 10.5 }}
                      onClick={() => toggleSwitchComponent(selectedComp.id)}
                    >
                      Toggle ({selectedComp.closed ? 'CLOSED -> OPEN' : 'OPEN -> CLOSED'})
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-danger mono"
                  style={{ padding: '3px 8px', fontSize: 10.5 }}
                  data-testid="inspector-remove-btn"
                  onClick={() => removeComponent(selectedComp.id)}
                >
                  <Trash2 size={12} /> Remove Part
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* 3. Patch Wires Manager */}
      <div
        style={{
          border: '1px solid var(--rule-soft)',
          borderRadius: 4,
          background: 'var(--bg-inset)',
          padding: 9,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-mute)' }}>
            PATCH WIRES ({wires.length}) — click to unplug
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              value={wireFrom}
              onChange={(e) => setWireFrom(e.target.value)}
              className="exp-select mono"
              style={{ width: 92, padding: '2px 5px', fontSize: 10.5 }}
            />
            <span className="mono" style={{ color: 'var(--ink-mute)' }}>→</span>
            <input
              value={wireTo}
              onChange={(e) => setWireTo(e.target.value)}
              className="exp-select mono"
              style={{ width: 92, padding: '2px 5px', fontSize: 10.5 }}
            />
            <button
              type="button"
              className="btn mono"
              style={{ padding: '2px 7px', fontSize: 10.5 }}
              data-testid="quick-add-wire-btn"
              onClick={() => addWire(wireFrom.trim(), wireTo.trim())}
            >
              + Wire
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {wires.map((w) => (
            <button
              key={w.id}
              type="button"
              className="btn mono"
              style={{ fontSize: 10.5, padding: '3px 7px' }}
              data-testid={`remove-wire-${w.id}`}
              onClick={() => removeWire(w.id)}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: w.color ?? '#3fe4ff' }} />
              {w.from} → {w.to} ×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
