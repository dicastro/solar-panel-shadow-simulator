import { Grid } from '../types/geometry';

interface PointGridInputProps {
  value: Grid;
  onChange: (value: Grid) => void;
  disabled?: boolean;
}

const MIN_POINTS = 1;
const MAX_POINTS = 16;

const clamp = (value: number): number =>
  Math.max(MIN_POINTS, Math.min(MAX_POINTS, Math.round(value)));

/** Sample points per zone, across its width and along its height. */
export function PointGridInput({ value, onChange, disabled }: PointGridInputProps) {
  const renderInput = (axis: keyof Grid) => (
    <input
      type="number"
      className="point-grid-input__field"
      value={value[axis]}
      min={MIN_POINTS}
      max={MAX_POINTS}
      onChange={e => onChange({ ...value, [axis]: clamp(Number(e.target.value)) })}
      disabled={disabled}
    />
  );

  return (
    <span className="point-grid-input">
      {renderInput('columns')}
      ×
      {renderInput('rows')}
    </span>
  );
}
