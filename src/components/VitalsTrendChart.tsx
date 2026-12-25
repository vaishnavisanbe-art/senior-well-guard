import React from 'react';
import type { HealthRecord } from '../types/healthcare';

interface VitalsTrendChartProps {
  records: HealthRecord[];
}

export const VitalsTrendChart: React.FC<VitalsTrendChartProps> = ({ records }) => {
  const vitalPoints = records
    .filter((r) => r.systolicBp !== null || r.heartRate !== null)
    .slice(0, 7)
    .reverse();

  if (vitalPoints.length < 2) {
    return (
      <div className="py-8 px-4 text-center text-sm text-[#667C70] bg-[#F6FAF7] rounded-xl border border-[#DCE6DF]">
        Log at least two vital readings with blood pressure or heart rate to display the clinical trend chart.
      </div>
    );
  }

  const width = 560;
  const height = 190;
  const padX = 44;
  const padY = 24;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const allValues: number[] = [];
  for (const p of vitalPoints) {
    if (p.systolicBp !== null) allValues.push(p.systolicBp);
    if (p.diastolicBp !== null) allValues.push(p.diastolicBp);
    if (p.heartRate !== null) allValues.push(p.heartRate);
  }
  const minVal = Math.max(40, Math.floor((Math.min(...allValues) - 10) / 10) * 10);
  const maxVal = Math.min(220, Math.ceil((Math.max(...allValues) + 10) / 10) * 10);
  const span = Math.max(20, maxVal - minVal);

  const xAt = (idx: number) =>
    padX + (vitalPoints.length === 1 ? innerW / 2 : (idx / (vitalPoints.length - 1)) * innerW);
  const yAt = (val: number) => padY + innerH - ((val - minVal) / span) * innerH;

  const buildPath = (getter: (r: HealthRecord) => number | null): string => {
    const coords: string[] = [];
    vitalPoints.forEach((p, idx) => {
      const v = getter(p);
      if (v !== null) {
        coords.push(`${coords.length === 0 ? 'M' : 'L'} ${xAt(idx).toFixed(1)} ${yAt(v).toFixed(1)}`);
      }
    });
    return coords.join(' ');
  };

  const sysPath = buildPath((r) => r.systolicBp);
  const diaPath = buildPath((r) => r.diastolicBp);
  const hrPath = buildPath((r) => r.heartRate);
  const yTicks = [minVal, Math.round((minVal + maxVal) / 2), maxVal];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-[#4A6054]">
        <span className="font-semibold text-[#12261C]">Recent Vitals Trend</span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#15803D] inline-block" aria-hidden="true" />
            Systolic BP
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#0F766E] inline-block" aria-hidden="true" />
            Diastolic BP
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#B45309] inline-block" aria-hidden="true" />
            Heart Rate
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[360px]"
          role="img"
          aria-label="Line chart of recent systolic blood pressure, diastolic blood pressure, and heart rate readings"
        >
          {yTicks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={tick}>
                <line
                  x1={padX}
                  x2={width - padX}
                  y1={y}
                  y2={y}
                  stroke="#DCE6DF"
                  strokeDasharray="3 3"
                />
                <text
                  x={padX - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#667C70] text-[10px] font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {sysPath && <path d={sysPath} fill="none" stroke="#15803D" strokeWidth="2.25" />}
          {diaPath && <path d={diaPath} fill="none" stroke="#0F766E" strokeWidth="2" />}
          {hrPath && (
            <path d={hrPath} fill="none" stroke="#B45309" strokeWidth="2" strokeDasharray="4 3" />
          )}

          {vitalPoints.map((p, idx) => (
            <g key={p.id}>
              {p.systolicBp !== null && (
                <circle cx={xAt(idx)} cy={yAt(p.systolicBp)} r="3.5" fill="#15803D" />
              )}
              {p.diastolicBp !== null && (
                <circle cx={xAt(idx)} cy={yAt(p.diastolicBp)} r="3" fill="#0F766E" />
              )}
              {p.heartRate !== null && (
                <circle cx={xAt(idx)} cy={yAt(p.heartRate)} r="3" fill="#B45309" />
              )}
              <text
                x={xAt(idx)}
                y={height - 4}
                textAnchor="middle"
                className="fill-[#667C70] text-[10px] font-mono"
              >
                {p.recordedDate.slice(5)}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
};
