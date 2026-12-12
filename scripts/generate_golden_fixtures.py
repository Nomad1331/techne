#!/usr/bin/env python3
"""
Independent SciPy nonlinear/transcendental reference fixture generator.
Solves the exact Kirchhoff + Shockley / Ebers-Moll equations independently of TypeScript
and writes packages/engine/fixtures/spice_golden/golden_circuits.json.
"""
import json
import math
from pathlib import Path
import numpy as np
from scipy.optimize import root

VT = 0.02585199
GMIN = 1e-12


def safe_exp(arg: float) -> float:
    if arg <= 40.0:
        return math.exp(arg)
    return math.exp(40.0) * (1.0 + (arg - 40.0))


def solve_zener_case(vin: float, rs: float = 220.0, rl: float = 1000.0, vz: float = 5.1, rz: float = 5.0, iknee: float = 5e-3):
    isat = 1e-12
    n = 1.5
    nvt = n * VT
    vz0 = max(0.5, vz - iknee * rz)

    # Unknowns: [v_out (cathode node), v_int (internal junction cathode)]
    # Anode is grounded (0V)
    def residual(x):
        vout, vint = x
        vd_int = -vint
        i_fwd = isat * (safe_exp(vd_int / nvt) - 1.0)
        i_rev = -iknee * safe_exp(-(vd_int + vz0) / nvt)
        i_diode = i_fwd + i_rev + GMIN * vd_int  # flows from GND -> vint
        # KCL at vout: (vout - vin)/rs + vout/rl + (vout - vint)/rz = 0
        f1 = (vout - vin) / rs + vout / rl + (vout - vint) / rz + GMIN * vout
        # KCL at vint: (vint - vout)/rz - i_diode = 0 (since i_diode enters vint from GND)
        f2 = (vint - vout) / rz - i_diode + GMIN * vint
        return [f1, f2]

    sol = root(residual, [min(vin, vz), min(vin, vz)], method="hybr", tol=1e-12)
    assert sol.success, f"Zener solve failed for vin={vin}: {sol.message}"
    vout, vint = float(sol.x[0]), float(sol.x[1])
    iz_rev = (vout - vint) / rz
    return {"vin": vin, "vout": vout, "iz_reverse_mA": iz_rev * 1e3}


RESP_PTS = [
    (350, 0.06), (405, 0.15), (470, 0.26), (525, 0.35),
    (590, 0.44), (635, 0.49), (700, 0.54), (850, 0.62),
    (940, 0.58), (1050, 0.18), (1120, 0.0),
]


def pd_responsivity(wl):
    if wl == "dark":
        return 0.0
    for i in range(len(RESP_PTS) - 1):
        w0, r0 = RESP_PTS[i]
        w1, r1 = RESP_PTS[i + 1]
        if w0 <= wl <= w1:
            return r0 + ((wl - w0) / (w1 - w0)) * (r1 - r0)
    return 0.0


def solve_photodiode_case(v_rev: float, wavelength, irradiance_mw_cm2: float = 1.5, area_cm2: float = 0.04, r_sense: float = 100.0):
    # Circuit: Cathode = +v_rev -> DMM shunt (100 Ohm) -> GND? Wait:
    # Let's wire: PHY8240D(+) = v_rev -> PD Cathode; PD Anode -> 100 Ohm (uA DMM) -> GND(0V).
    isat = 5e-9
    nvt = 1.4 * VT
    r_shunt = 5e7
    i_photo = pd_responsivity(wavelength) * irradiance_mw_cm2 * 1e-3 * area_cm2

    # Unknown: v_anode (cathode is fixed at v_rev)
    def residual(x):
        va = x[0]
        vd = va - v_rev
        i_pd = isat * (safe_exp(vd / nvt) - 1.0) - i_photo + vd / r_shunt + GMIN * vd  # anode -> cathode
        # KCL at anode: i_pd + va / r_sense = 0
        return [i_pd + va / r_sense + GMIN * va]

    sol = root(residual, [0.0], method="hybr", tol=1e-13)
    assert sol.success
    va = float(sol.x[0])
    i_rev_ua = (va / r_sense) * 1e6  # current entering anode from GND -> cathode
    return {"v_rev": v_rev, "wavelength": wavelength, "i_reverse_uA": i_rev_ua}


def solve_bjt_ce_case(vbb: float, vcc: float = 10.0, rc: float = 1000.0, rb: float = 10000.0):
    isat = 1e-14
    beta_f = 100.0
    beta_r = 2.0
    vaf = 100.0

    # Emitter grounded (0V). Unknowns: [vc, vb]
    def residual(x):
        vc, vb = x
        vbe = vb
        vbc = vb - vc
        icc = isat * (safe_exp(vbe / VT) - 1.0)
        iec = isat * (safe_exp(vbc / VT) - 1.0)
        early = max(0.5, 1.0 + vc / vaf)
        i_ct = (icc - iec) * early
        i_be = icc / beta_f + GMIN * vbe
        i_bc = iec / beta_r + GMIN * vbc
        i_c = i_ct - i_bc
        i_b = i_be + i_bc
        f_c = (vc - vcc) / rc + i_c + GMIN * vc
        f_b = (vb - vbb) / rb + i_b + GMIN * vb
        return [f_c, f_b]

    guess = [min(vcc, 0.2 if vbb > 1.2 else vcc - 2.0), min(0.7, max(0.0, vbb))]
    sol = root(residual, guess, method="hybr", tol=1e-12)
    assert sol.success, f"BJT failed for vbb={vbb}: {sol.message}"
    vc, vb = float(sol.x[0]), float(sol.x[1])
    return {"vbb": vbb, "vce": vc, "vbe": vb, "ic_mA": ((vcc - vc) / rc) * 1e3}


def main():
    out = {
        "generator": "scipy.optimize.root (independent reference solver)",
        "zener_sweep": [solve_zener_case(v) for v in [2.0, 4.0, 5.1, 6.0, 8.0, 10.0, 12.0]],
        "photodiode_spectral": [
            solve_photodiode_case(3.0, wl)
            for wl in ["dark", 405, 470, 525, 590, 635, 850]
        ],
        "bjt_ce_transfer": [solve_bjt_ce_case(vbb) for vbb in [0.2, 0.7, 1.2, 2.0, 5.0]],
        "rc_step_analytical": [
            {"t_ms": t_ms, "vc_exact": 10.0 * (1.0 - math.exp(-(t_ms * 1e-3) / (1000.0 * 10e-6)))}
            for t_ms in [0.0, 5.0, 10.0, 20.0, 30.0]
        ],
    }
    target = Path(__file__).resolve().parent.parent / "packages" / "engine" / "fixtures" / "spice_golden" / "golden_circuits.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote independent SciPy golden fixture to {target}")


if __name__ == "__main__":
    main()
