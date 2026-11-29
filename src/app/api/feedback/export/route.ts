import { NextResponse } from 'next/server';
import { isExportAuthorized, listFeedback, QUESTIONS } from '@/server/feedback';

export const dynamic = 'force-dynamic';

/** For the planner agent: every answer and idea plus the question list. Needs FEEDBACK_EXPORT_TOKEN. */
export async function GET(req: Request) {
  if (!isExportAuthorized(req.headers.get('authorization'), process.env.FEEDBACK_EXPORT_TOKEN)) {
    return new NextResponse('Not found', { status: 404 });
  }
  return NextResponse.json({ questions: QUESTIONS, feedback: await listFeedback() }, { headers: { 'Cache-Control': 'no-store' } });
}
