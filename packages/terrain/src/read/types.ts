import type { Survey } from '../make';

export type { Survey };

/** A survey as a file has it, and what the file leaves to a guess. */
export interface ReadSurvey {
  readonly survey: Survey;
  /** mm in a unit of the file. */
  readonly unit: number;
  /** The file says its unit. */
  readonly sure: boolean;
  /** The file has several surfaces, and this is the one taken. */
  readonly oneOf?: { readonly name: string; readonly count: number };
}

export class SurveyError extends Error {
  constructor(readonly code: 'format' | 'empty' | 'flat') {
    super(code);
    this.name = 'SurveyError';
  }
}

export const METRE = 1000;
export const FOOT = 304.8;
export const SURVEY_FOOT = 1_200_000 / 3937;
