import { Config, PanelSetupConfiguration } from '../types/config';
import { FunctionalValidator, FunctionalValidationIssue } from './FunctionalValidator';
import { PanelOverrideResolver } from '../factory/PanelOverrideResolver';
import { STRING_COLOURS } from '../utils/StringColourUtils';

const MAX_COLOURS = STRING_COLOURS.length;

const countDistinctStrings = (setupConfig: PanelSetupConfiguration): number =>
  new Set(PanelOverrideResolver.resolveSetup(setupConfig).map(panel => panel.string)).size;

/**
 * Warns when a setup uses more distinct strings than available colours.
 * When this happens, string colours will repeat and the visual distinction
 * between strings is lost.
 */
export class StringCountValidator implements FunctionalValidator {
  validate(config: Config): FunctionalValidationIssue[] {
    const issues: FunctionalValidationIssue[] = [];

    for (const setup of config.setups) {
      const count = countDistinctStrings(setup);
      if (count > MAX_COLOURS) {
        issues.push({
          type: 'string-count',
          severity: 'warning',
          data: {
            setupLabel: setup.label,
            stringCount: count,
            maxColours: MAX_COLOURS,
          },
        });
      }
    }

    return issues;
  }
}
