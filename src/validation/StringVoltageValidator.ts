import { Config } from '../types/config';
import { PanelOverrideResolver } from '../factory/PanelOverrideResolver';
import { FunctionalValidator, FunctionalValidationIssue } from './FunctionalValidator';

/**
 * Warns when the voltage of an unshaded string is outside the MPPT range of its
 * inverter, because the string would then produce less than it could, or nothing.
 */
export class StringVoltageValidator implements FunctionalValidator {
  validate(config: Config): FunctionalValidationIssue[] {
    return config.setups.flatMap(setup => {
      const range = setup.inverter?.mpptVoltageRange ?? config.site.inverter?.mpptVoltageRange;
      if (!range) return [];
      const [min, max] = range;

      const voltageByString = new Map<string, number>();
      PanelOverrideResolver.resolveSetup(setup).forEach(panel => {
        const voltage = voltageByString.get(panel.string) ?? 0;
        voltageByString.set(panel.string, voltage + panel.maxPowerVoltage);
      });

      return [...voltageByString]
        .filter(([, voltage]) => voltage < min || voltage > max)
        .map(([string, voltage]): FunctionalValidationIssue => ({
          type: 'string-voltage',
          severity: 'warning',
          data: { setupLabel: setup.label, string, voltage: Math.round(voltage), min, max },
        }));
    });
  }
}
