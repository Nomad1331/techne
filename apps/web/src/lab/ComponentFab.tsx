import { useState } from 'react';
import { ChevronDown, ChevronRight, Crosshair, Plus, Search, Trash2, X } from 'lucide-react';
import type { CircuitComponent } from '@techne/engine';
import { useLab, type PlacingPartDraft } from '../store/labStore.js';

type PartKind = PlacingPartDraft['kind'];

interface CatalogItem {
  kind: PartKind;
  name: string;
  subtitle: string;
  pins: 2 | 3;
  defaultVal: number;
  unit: string;
  presets?: Array<{ label: string; val: number }>;
}

const COMPONENT_CATALOG: CatalogItem[] = [
  {
    kind: 'resistor',
    name: 'Resistor',
    subtitle: 'EIA 4-band axial · Ohms',
    pins: 2,
    defaultVal: 1000,
    unit: 'Ω',
    presets: [
      { label: '100Ω', val: 100 },
      { label: '220Ω', val: 220 },
      { label: '330Ω', val: 330 },
      { label: '470Ω', val: 470 },
      { label: '680Ω', val: 680 },
      { label: '1kΩ', val: 1000 },
      { label: '2.2kΩ', val: 2200 },
      { label: '4.7kΩ', val: 4700 },
      { label: '10kΩ', val: 10000 },
    ],
  },
  {
    kind: 'capacitor',
    name: 'Capacitor',
    subtitle: 'Radial electrolytic · μF',
    pins: 2,
    defaultVal: 10,
    unit: 'μF',
    presets: [
      { label: '0.1μF', val: 0.1 },
      { label: '1μF', val: 1 },
      { label: '10μF', val: 10 },
      { label: '100μF', val: 100 },
      { label: '470μF', val: 470 },
    ],
  },
  {
    kind: 'inductor',
    name: 'Inductor',
    subtitle: 'Copper coil · mH',
    pins: 2,
    defaultVal: 10,
    unit: 'mH',
    presets: [
      { label: '1mH', val: 1 },
      { label: '10mH', val: 10 },
      { label: '47mH', val: 47 },
      { label: '100mH', val: 100 },
    ],
  },
  {
    kind: 'diode',
    name: 'PN Diode (1N4007)',
    subtitle: 'Silicon rectifier · Anode → Cathode',
    pins: 2,
    defaultVal: 0.7,
    unit: '',
  },
  {
    kind: 'zener',
    name: 'Zener Diode',
    subtitle: 'Voltage regulator · Anode → Cathode',
    pins: 2,
    defaultVal: 5.1,
    unit: 'V',
    presets: [
      { label: '3.3V', val: 3.3 },
      { label: '5.1V', val: 5.1 },
      { label: '6.8V', val: 6.8 },
      { label: '9.1V', val: 9.1 },
      { label: '12V', val: 12 },
    ],
  },
  {
    kind: 'bjt_npn',
    name: 'NPN BJT (2N2222)',
    subtitle: '3-pin TO-92 [C, B, E]',
    pins: 3,
    defaultVal: 100,
    unit: 'β',
  },
  {
    kind: 'mosfet_n',
    name: 'NMOSFET (2N7000)',
    subtitle: '3-pin TO-92 [D, G, S]',
    pins: 3,
    defaultVal: 1.5,
    unit: 'Vth',
  },
  {
    kind: 'switch',
    name: 'SPST Slide Switch',
    subtitle: 'Interactive toggle switch on board',
    pins: 2,
    defaultVal: 1,
    unit: '',
  },
];

export function ComponentFab() {
  const {
    spec,
    components,
    selectedComponentId,
    placingPart,
    setSelectedComponentId,
    startPlacingPart,
    updateComponentValue,
    toggleSwitchComponent,
    removeComponent,
  } = useLab();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expandedKind, setExpandedKind] = useState<PartKind>('resistor');
  const [draftVal, setDraftVal] = useState<number>(1000);

  if (spec.benchType !== 'breadboard') return null;

  const filtered = COMPONENT_CATALOG.filter((item) =>
    `${item.name} ${item.subtitle} ${item.kind}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const selectedComp: CircuitComponent | null =
    components.find((c) => c.id === selectedComponentId) ?? null;

  const selectRow = (item: CatalogItem) => {
    setExpandedKind(item.kind);
    setDraftVal(item.defaultVal);
  };

  const armPlacement = (item: CatalogItem, valToUse: number) => {
    startPlacingPart({ kind: item.kind, value: valToUse });
    setOpen(false);
  };

  return (
    <>
      {/* Selected Component Quick Floating Inspector (bottom-left over canvas) */}
      {selectedComp && (
        <div
          data-testid="component-inspector"
          style={{
            position: 'absolute',
            bottom: 14,
            left: 14,
            zIndex: 12,
            background: 'rgba(11, 14, 19, 0.94)',
            border: '1px solid var(--trace)',
            borderRadius: 6,
            padding: '7px 10px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--trace)' }}>
            {selectedComp.id} [{selectedComp.pins.join('·')}]
          </span>

          {(selectedComp.kind === 'resistor' ||
            selectedComp.kind === 'capacitor' ||
            selectedComp.kind === 'inductor' ||
            selectedComp.kind === 'zener') && (
            <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5 }}>
              <input
                type="number"
                data-testid="inspector-value-input"
                className="exp-select mono"
                style={{ width: 80, padding: '2px 6px' }}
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
              <span style={{ color: 'var(--ink-dim)' }}>
                {selectedComp.kind === 'resistor'
                  ? 'Ω'
                  : selectedComp.kind === 'capacitor'
                    ? 'μF'
                    : selectedComp.kind === 'inductor'
                      ? 'mH'
                      : 'V'}
              </span>
            </label>
          )}

          {selectedComp.kind === 'switch' && (
            <button
              type="button"
              className="btn mono"
              style={{ padding: '2px 7px', fontSize: 10.5 }}
              onClick={() => toggleSwitchComponent(selectedComp.id)}
            >
              {selectedComp.closed ? 'CLOSED -> Open' : 'OPEN -> Close'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-danger mono"
            style={{ padding: '3px 7px', fontSize: 10.5 }}
            data-testid="inspector-remove-btn"
            onClick={() => removeComponent(selectedComp.id)}
            title="Remove part from breadboard"
          >
            <Trash2 size={12} />
          </button>
          <button
            type="button"
            className="btn mono"
            style={{ padding: '3px 6px', fontSize: 10.5 }}
            onClick={() => setSelectedComponentId(null)}
            title="Close"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Floating Bottom-Right Component Menu & '+' Bubble FAB */}
      <div
        style={{
          position: 'absolute',
          bottom: 14,
          right: 14,
          zIndex: 15,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 8,
        }}
      >
        {open && (
          <div
            data-testid="component-fab-menu"
            style={{
              width: 300,
              maxHeight: 350,
              display: 'flex',
              flexDirection: 'column',
              background: 'rgba(11, 14, 19, 0.96)',
              border: '1px solid var(--rule)',
              borderRadius: 8,
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.6)',
              overflow: 'hidden',
            }}
          >
            {/* Header + Search Input */}
            <div
              style={{
                padding: '8px 10px',
                borderBottom: '1px solid var(--rule-soft)',
                background: 'var(--bg-elevated)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="mono" style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--trace)' }}>
                  COMPONENT TRAY ({components.length} ON BOARD)
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  style={{ background: 'none', border: 0, color: 'var(--ink-mute)', cursor: 'pointer', padding: 2 }}
                >
                  <X size={14} />
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 8px',
                  borderRadius: 4,
                  border: '1px solid var(--rule)',
                  background: 'var(--bg-inset)',
                }}
              >
                <Search size={13} color="#6b778a" />
                <input
                  type="text"
                  value={query}
                  data-testid="fab-search-input"
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search resistor, zener, BJT..."
                  style={{
                    flex: 1,
                    background: 'transparent',
                    border: 0,
                    outline: 'none',
                    color: 'var(--ink)',
                    fontFamily: 'var(--sans)',
                    fontSize: 12,
                  }}
                />
              </div>
            </div>

            {/* Scrollable Collapsible List */}
            <div style={{ flex: 1, overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filtered.map((item) => {
                const isExpanded = expandedKind === item.kind;
                return (
                  <div
                    key={item.kind}
                    style={{
                      border: '1px solid var(--rule-soft)',
                      borderRadius: 5,
                      background: isExpanded ? 'rgba(63,228,255,0.06)' : 'var(--bg-inset)',
                    }}
                  >
                    <button
                      type="button"
                      data-testid={`fab-item-${item.kind}`}
                      onClick={() => selectRow(item)}
                      style={{
                        width: '100%',
                        background: 'transparent',
                        border: 0,
                        padding: '7px 8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer',
                        color: 'var(--ink)',
                        textAlign: 'left',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                        <div className="mono" style={{ fontSize: 10, color: 'var(--ink-mute)' }}>
                          {item.subtitle}
                        </div>
                      </div>
                      {isExpanded ? <ChevronDown size={14} color="#3fe4ff" /> : <ChevronRight size={14} color="#6b778a" />}
                    </button>

                    {isExpanded && (
                      <div
                        style={{
                          padding: '6px 8px 8px',
                          borderTop: '1px solid var(--rule-soft)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        {item.presets && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {item.presets.map((p) => (
                              <button
                                key={p.label}
                                type="button"
                                className="btn mono"
                                style={{
                                  padding: '2px 6px',
                                  fontSize: 10,
                                  borderColor: draftVal === p.val ? 'var(--led-green)' : 'var(--rule-soft)',
                                  color: draftVal === p.val ? 'var(--led-green)' : 'var(--ink-dim)',
                                }}
                                onClick={() => setDraftVal(p.val)}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          {item.unit ? (
                            <label className="mono" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5 }}>
                              <input
                                type="number"
                                min={0.01}
                                step={item.kind === 'resistor' ? 10 : 0.1}
                                data-testid={`fab-value-${item.kind}`}
                                value={Number.isFinite(draftVal) ? draftVal : ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setDraftVal(raw === '' ? NaN : Number(raw));
                                }}
                                onBlur={() => {
                                  if (!Number.isFinite(draftVal) || draftVal <= 0) setDraftVal(item.defaultVal);
                                }}
                                className="exp-select mono"
                                style={{ width: 76, padding: '3px 5px' }}
                              />
                              <span style={{ color: 'var(--ink-dim)' }}>{item.unit}</span>
                            </label>
                          ) : (
                            <span className="mono" style={{ fontSize: 10, color: 'var(--ink-dim)' }}>
                              {item.pins}-pin package
                            </span>
                          )}

                          <button
                            type="button"
                            className="btn btn-primary mono"
                            data-testid={`fab-place-${item.kind}`}
                            style={{ padding: '4px 8px', fontSize: 10.5 }}
                            onClick={() =>
                              armPlacement(item, Number.isFinite(draftVal) && draftVal > 0 ? draftVal : item.defaultVal)
                            }
                          >
                            <Crosshair size={12} /> Click 3D Holes
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {filtered.length === 0 && (
                <div className="mono" style={{ padding: 12, textAlign: 'center', fontSize: 11, color: 'var(--ink-mute)' }}>
                  No matching component
                </div>
              )}
            </div>
          </div>
        )}

        {/* '+' Floating Action Bubble */}
        <button
          type="button"
          data-testid="component-fab-btn"
          onClick={() => {
            if (placingPart) {
              startPlacingPart(null);
            } else {
              setOpen((v) => !v);
            }
          }}
          title={placingPart ? 'Cancel hole placement' : 'Add custom component to breadboard'}
          style={{
            height: 44,
            padding: open || placingPart ? '0 14px' : '0 15px',
            borderRadius: 999,
            border: `1px solid ${placingPart ? 'var(--led-green)' : 'rgba(63,228,255,0.55)'}`,
            background: placingPart
              ? 'rgba(34, 229, 107, 0.18)'
              : open
                ? 'var(--bg-elevated)'
                : 'rgba(11, 14, 19, 0.92)',
            color: placingPart ? 'var(--led-green)' : 'var(--trace)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontFamily: 'var(--mono)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            boxShadow: '0 8px 22px rgba(0, 0, 0, 0.5)',
          }}
        >
          {placingPart ? <X size={16} /> : <Plus size={17} />}
          <span>{placingPart ? 'Cancel Place' : open ? 'Close' : 'Add Part'}</span>
        </button>
      </div>
    </>
  );
}
