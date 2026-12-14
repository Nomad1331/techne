import { CheckCircle2, GitCompare } from 'lucide-react';
import { useLab } from '../store/labStore.js';

export function CrossCheckPanel() {
  const { solved, solvedCrossCheck, components } = useLab();
  if (!solvedCrossCheck) return null;

  const resolveStripNet = (cols: string[]) => {
    for (const pin of cols) {
      if (solved.netlist.terminalToNet[pin]) return solved.netlist.terminalToNet[pin];
    }
    return undefined;
  };
  const netA = resolveStripNet(['A18', 'B18', 'C18', 'D18', 'E18']);
  const netB = resolveStripNet(['A26', 'B26', 'C26', 'D26', 'E26']);
  const vAmna = (netA ? solved.solution.nodeVoltages[netA] : undefined) ?? 0;
  const vBmna = (netB ? solved.solution.nodeVoltages[netB] : undefined) ?? 0;
  const iLmna = solved.solution.branchCurrents.RL ?? 0;

  const rlPresent = components.some((c) => c.id === 'RL');
  const errVa = Math.abs(solvedCrossCheck.vAAnalyticalV - vAmna);
  const errVb = Math.abs(solvedCrossCheck.vBAnalyticalV - vBmna);
  const errIl = Math.abs(solvedCrossCheck.iLoadAnalyticalA - (rlPresent ? iLmna : 0));
  const verified = errVa < 1e-3 && errVb < 1e-3 && errIl < 1e-4;

  return (
    <div
      style={{
        border: '1px solid rgba(34, 229, 107, 0.35)',
        borderRadius: 5,
        background: '#091017',
        padding: 9,
        display: 'flex',
        flexDirection: 'column',
        gap: 7,
      }}
      data-testid="panel-crosscheck"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: '#22e56b' }}>
          <GitCompare size={14} />
          <span>BEEE-11* ANALYTICAL VS MNA PARITY</span>
        </div>
        <span
          className="mono"
          data-testid="crosscheck-status"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 10,
            color: verified ? '#22e56b' : '#fbbf24',
          }}
        >
          <CheckCircle2 size={12} />
          {verified ? 'EXACT PARITY' : 'TOPOLOGY CHANGED'}
        </span>
      </div>

      <table className="mono" style={{ width: '100%', fontSize: 10.5, borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ color: 'var(--ink-mute)', textAlign: 'left', borderBottom: '1px solid var(--rule)' }}>
            <th style={{ padding: '3px 4px' }}>Quantity</th>
            <th style={{ padding: '3px 4px' }}>Analytical</th>
            <th style={{ padding: '3px 4px' }}>@techne MNA</th>
            <th style={{ padding: '3px 4px' }}>|Δ|</th>
          </tr>
        </thead>
        <tbody>
          <tr style={{ borderBottom: '1px solid var(--rule-soft)' }}>
            <td style={{ padding: '3px 4px' }}>Node V_A</td>
            <td style={{ padding: '3px 4px' }}>{solvedCrossCheck.vAAnalyticalV.toFixed(4)} V</td>
            <td style={{ padding: '3px 4px', color: '#38bdf8' }}>{vAmna.toFixed(4)} V</td>
            <td style={{ padding: '3px 4px', color: '#22e56b' }} data-testid="crosscheck-va-diff">
              {errVa.toExponential(1)}
            </td>
          </tr>
          <tr style={{ borderBottom: '1px solid var(--rule-soft)' }}>
            <td style={{ padding: '3px 4px' }}>Node V_B</td>
            <td style={{ padding: '3px 4px' }}>{solvedCrossCheck.vBAnalyticalV.toFixed(4)} V</td>
            <td style={{ padding: '3px 4px', color: '#38bdf8' }}>{vBmna.toFixed(4)} V</td>
            <td style={{ padding: '3px 4px', color: '#22e56b' }}>{errVb.toExponential(1)}</td>
          </tr>
          <tr>
            <td style={{ padding: '3px 4px' }}>Load I_RL</td>
            <td style={{ padding: '3px 4px' }}>{(solvedCrossCheck.iLoadAnalyticalA * 1000).toFixed(3)} mA</td>
            <td style={{ padding: '3px 4px', color: '#38bdf8' }}>
              {(rlPresent ? iLmna * 1000 : 0).toFixed(3)} mA
            </td>
            <td style={{ padding: '3px 4px', color: '#22e56b' }} data-testid="crosscheck-il-diff">
              {errIl.toExponential(1)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
