import { describe, expect, it } from 'vitest';
import {
  areTopologiesEquivalent,
  compileBreadboardNetlist,
  createDefaultBenchRegistry,
  resolveBreadboardStrip,
} from '../src/circuit/breadboard.js';
import type { BreadboardCircuitInput } from '../src/circuit/types.js';

describe('Brick 02 — BreadboardGraph, TerminalRegistry & Guided Isomorphism', () => {
  it('PASS: resolves standard 830-tie-point vertical strips, trench isolation, and split rails', () => {
    expect(resolveBreadboardStrip('A10')).toBe('STRIP:TOP:10');
    expect(resolveBreadboardStrip('E10')).toBe('STRIP:TOP:10');
    expect(resolveBreadboardStrip('F10')).toBe('STRIP:BOT:10');
    expect(resolveBreadboardStrip('J10')).toBe('STRIP:BOT:10');
    expect(resolveBreadboardStrip('A11')).toBe('STRIP:TOP:11');

    // Invalid coordinates must return null
    expect(resolveBreadboardStrip('K10')).toBeNull();
    expect(resolveBreadboardStrip('A64')).toBeNull();
    expect(resolveBreadboardStrip('A0')).toBeNull();

    // Split rails isolate left half (1..25) from right half (26..50) unless bridged
    expect(resolveBreadboardStrip('TOP+:5', { splitRails: true })).toBe('BUS:TOP_POS:L');
    expect(resolveBreadboardStrip('TOP+:40', { splitRails: true })).toBe('BUS:TOP_POS:R');
  });

  it('PASS: compiles shifted/mirrored Zener regulator with reversed symmetric resistor as equivalent', () => {
    // Reference: TOP+ -> R1(B5..B10) -> Node(K = TOP:10) -> Zener(Anode=G10..BOT/TOP-, Cathode=C10)
    const reference: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'TOP+:1' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'TOP-:1' },
        { id: 'w3', from: 'TOP+:5', to: 'A5' },
        { id: 'w4', from: 'J10', to: 'TOP-:10' },
      ],
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 10 },
        { id: 'r1', kind: 'resistor', pins: ['B5', 'B10'], resistanceOhms: 1000 },
        { id: 'dz', kind: 'zener', pins: ['G10', 'C10'], zenerVoltageV: 5.1 },
      ],
    };

    // Student builds same circuit shifted to columns 30..42 on BOT rail, reversing resistor pins
    const student: BreadboardCircuitInput = {
      wires: [
        { id: 'sw1', from: 'PHY8240D:CH1+', to: 'BOT+:2' },
        { id: 'sw2', from: 'PHY8240D:CH1-', to: 'BOT-:2' },
        { id: 'sw3', from: 'BOT+:30', to: 'F30' },
        { id: 'sw4', from: 'A42', to: 'BOT-:42' },
      ],
      components: [
        { id: 'v_sup', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 10 },
        { id: 'res', kind: 'resistor', pins: ['H42', 'H30'], resistanceOhms: 1000 }, // swapped pins, symmetric!
        { id: 'z1', kind: 'zener', pins: ['B42', 'G42'], zenerVoltageV: 5.1 }, // anode at B42(BOT-), cathode at G42(R node)
      ],
    };

    // Wait: in student circuit, H42 is in BOT:42 (connected to G42, NOT A42!), and A42 is BOT-.
    // Wait: let's make sure the target and student circuits actually match node-for-node!
    // Reference: Node(+) -> R1 -> Node(K) -> Zener(Cathode=Node(K), Anode=Node(-))
    // Student: BOT+(+) -> F30 -> res(H30..H42) -> Node(K = BOT:42 = G42) -> Zener(Anode=B42=TOP:42=BOT-, Cathode=G42=Node(K)).
    const refCompiled = compileBreadboardNetlist(reference);
    const stuCompiled = compileBreadboardNetlist(student);

    expect(refCompiled.stats.hasErrors).toBe(false);
    expect(stuCompiled.stats.hasErrors).toBe(false);
    expect(refCompiled.diagnostics).toHaveLength(0);
    expect(stuCompiled.diagnostics).toHaveLength(0);

    const cmp = areTopologiesEquivalent(stuCompiled, refCompiled);
    expect(cmp.equivalent).toBe(true);
    expect(cmp.componentMapping?.['dz']).toBe('z1');
  });

  it('KNOWN-BAD-RED: shifting one resistor leg by 1 column breaks equivalence and emits DANGLING_PIN', () => {
    const base: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'A5' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'A12' },
      ],
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 5 },
        { id: 'r1', kind: 'resistor', pins: ['B5', 'B12'], resistanceOhms: 470 },
      ],
    };

    const broken: BreadboardCircuitInput = {
      ...base,
      components: [
        base.components[0],
        { id: 'r1', kind: 'resistor', pins: ['B5', 'B13'], resistanceOhms: 470 }, // Off by 1 column!
      ],
    };

    const baseNet = compileBreadboardNetlist(base);
    const brokenNet = compileBreadboardNetlist(broken);

    expect(brokenNet.diagnostics.some((d) => d.code === 'DANGLING_PIN' && d.terminal === 'B13')).toBe(true);
    const cmp = areTopologiesEquivalent(brokenNet, baseNet);
    expect(cmp.equivalent).toBe(false);
  });

  it('KNOWN-BAD-RED: reversing polarized Zener diode fails topology equivalence', () => {
    const target: BreadboardCircuitInput = {
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'A5' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'F10' },
      ],
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 10 },
        { id: 'r1', kind: 'resistor', pins: ['B5', 'B10'], resistanceOhms: 1000 },
        { id: 'dz', kind: 'zener', pins: ['G10', 'C10'], zenerVoltageV: 5.1 }, // Anode=G10(-), Cathode=C10
      ],
    };

    const reversedZener: BreadboardCircuitInput = {
      ...target,
      components: [
        target.components[0],
        target.components[1],
        { id: 'dz', kind: 'zener', pins: ['C10', 'G10'], zenerVoltageV: 5.1 }, // Reversed!
      ],
    };

    const cmp = areTopologiesEquivalent(
      compileBreadboardNetlist(reversedZener),
      compileBreadboardNetlist(target),
    );
    expect(cmp.equivalent).toBe(false);
  });

  it('KNOWN-BAD-RED: catches vertical-strip shorted component, supply rail short, DMM socket mismatch, invalid pins, and empty circuits', () => {
    // 1. Resistor plugged into same vertical column A10..E10
    const shortedPart = compileBreadboardNetlist({
      components: [{ id: 'r_bad', kind: 'resistor', pins: ['A10', 'E10'], resistanceOhms: 220 }],
    });
    expect(shortedPart.diagnostics.some((d) => d.code === 'SHORTED_COMPONENT')).toBe(true);

    // 2. Supply rail short (CH1+ and CH1- wired onto TOP+)
    const railShort = compileBreadboardNetlist({
      wires: [
        { id: 'w1', from: 'PHY8240D:CH1+', to: 'TOP+:1' },
        { id: 'w2', from: 'PHY8240D:CH1-', to: 'TOP+:2' },
      ],
      components: [
        { id: 'psu', kind: 'dc_voltage_source', pins: ['PHY8240D:CH1+', 'PHY8240D:CH1-'], voltageV: 5 },
      ],
    });
    expect(railShort.stats.hasErrors).toBe(true);
    expect(railShort.diagnostics.some((d) => d.code === 'SUPPLY_RAIL_SHORT')).toBe(true);

    // 3. DMM 10A mode with red probe in VOmA socket
    const badDmm = compileBreadboardNetlist({
      components: [
        { id: 'dmm1', kind: 'dmm', pins: ['A5', 'A6'], mode: 'DC_10A', socket: 'VOmA' },
      ],
    });
    expect(badDmm.stats.hasErrors).toBe(true);
    expect(badDmm.diagnostics.some((d) => d.code === 'DMM_SOCKET_MODE_MISMATCH')).toBe(true);

    // 4. Unregistered external terminal & out-of-bounds breadboard coordinate
    const badTerm = compileBreadboardNetlist(
      {
        components: [{ id: 'r', kind: 'resistor', pins: ['UNKNOWN:X', 'Z99'], resistanceOhms: 100 }],
      },
      createDefaultBenchRegistry(),
    );
    expect(badTerm.stats.hasErrors).toBe(true);
    expect(badTerm.diagnostics.some((d) => d.code === 'UNREGISTERED_EXTERNAL_TERMINAL')).toBe(true);
    expect(badTerm.diagnostics.some((d) => d.code === 'INVALID_TERMINAL')).toBe(true);

    // 5. Degenerate empty circuit check
    const emptyA = compileBreadboardNetlist({ components: [] });
    const emptyB = compileBreadboardNetlist({ components: [] });
    expect(emptyA.diagnostics.some((d) => d.code === 'EMPTY_CIRCUIT')).toBe(true);
    expect(areTopologiesEquivalent(emptyA, emptyB).equivalent).toBe(false);

    // 6. OFF DMM or open switch must NOT mask DANGLING_PIN on another component's leg
    const maskedDangle = compileBreadboardNetlist({
      components: [
        { id: 'r1', kind: 'resistor', pins: ['A1', 'A5'], resistanceOhms: 1000 },
        { id: 'dmm_off', kind: 'dmm', pins: ['B5', 'B10'], mode: 'OFF' },
        { id: 'sw_open', kind: 'switch', pins: ['C1', 'C20'], closed: false },
      ],
    });
    expect(maskedDangle.diagnostics.some((d) => d.code === 'DANGLING_PIN' && d.terminal === 'A1')).toBe(true);
    expect(maskedDangle.diagnostics.some((d) => d.code === 'DANGLING_PIN' && d.terminal === 'A5')).toBe(true);
  });

  it('PASS: split power rails stay isolated until bridged with a jumper wire', () => {
    const splitUnbridged = compileBreadboardNetlist({
      breadboard: { splitRails: true },
      wires: [{ id: 'w1', from: 'TOP+:5', to: 'A5' }],
      components: [
        { id: 'r', kind: 'resistor', pins: ['TOP+:40', 'B5'], resistanceOhms: 1000 },
      ],
    });
    expect(splitUnbridged.terminalToNet['TOP+:5']).not.toBe(splitUnbridged.terminalToNet['TOP+:40']);

    const splitBridged = compileBreadboardNetlist({
      breadboard: { splitRails: true },
      wires: [
        { id: 'w1', from: 'TOP+:5', to: 'A5' },
        { id: 'bridge', from: 'TOP+:25', to: 'TOP+:26' },
      ],
      components: [
        { id: 'r', kind: 'resistor', pins: ['TOP+:40', 'B5'], resistanceOhms: 1000 },
      ],
    });
    expect(splitBridged.terminalToNet['TOP+:5']).toBe(splitBridged.terminalToNet['TOP+:40']);
  });
});
