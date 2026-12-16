/**
 * Client write for a DM report. Same `reports` collection and field set iOS
 * writes. `createdAt` is the server time so the dm_message rule accepts it.
 */

import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  DM_REPORT_FAILED,
  DM_REPORT_WRITE_TIMEOUT_MS,
  dmMessageReportDocument,
  dmReportInputError,
  withTimeout,
  type DmReportInput,
} from '@/lib/dm/safety';

export async function fileDmMessageReport(input: DmReportInput): Promise<string> {
  const invalid = dmReportInputError(input);
  if (invalid) throw new Error(invalid);
  const ref = doc(collection(db, COLLECTIONS.reports));
  const write = setDoc(ref, dmMessageReportDocument(input, serverTimestamp()));
  await withTimeout(write, DM_REPORT_WRITE_TIMEOUT_MS, DM_REPORT_FAILED);
  return ref.id;
}
