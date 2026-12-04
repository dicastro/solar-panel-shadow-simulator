import { Config } from '../types/config';

export type ValidationSeverity = 'error' | 'warning';
export type ValidationType = 'angle' | 'railing-support-count' | 'string-count' | 'string-voltage';

export interface AngleIssueData {
  readonly pointPrev: readonly [number, number];
  readonly point: readonly [number, number];
  readonly pointNext: readonly [number, number];
}

export type RailingSupportCountIssueData =
  | {
      readonly isDefault: true;
      readonly count: number;
    }
  | {
      readonly isDefault: false;
      readonly wallIndex: number;
      readonly count: number;
    };

export interface StringCountIssueData {
  readonly setupLabel: string;
  readonly stringCount: number;
  readonly maxColours: number;
}

export interface StringVoltageIssueData {
  readonly setupLabel: string;
  readonly string: string;
  readonly voltage: number;
  readonly min: number;
  readonly max: number;
}

export type FunctionalValidationIssue =
  | { readonly type: 'angle'; readonly severity: ValidationSeverity; readonly data: AngleIssueData }
  | { readonly type: 'railing-support-count'; readonly severity: ValidationSeverity; readonly data: RailingSupportCountIssueData }
  | { readonly type: 'string-count'; readonly severity: ValidationSeverity; readonly data: StringCountIssueData }
  | { readonly type: 'string-voltage'; readonly severity: ValidationSeverity; readonly data: StringVoltageIssueData };

export interface FunctionalValidator {
  validate(config: Config): FunctionalValidationIssue[];
}
