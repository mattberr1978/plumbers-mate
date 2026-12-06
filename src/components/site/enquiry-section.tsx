import type { Engineer } from '@/db/schema';
import { isFeatureOn } from '@/server/features';
import { displayNumber } from '@/server/site';
import EnquiryForm from '@/components/site/enquiry-form';
import { nbH2, nbKicker } from '@/components/site/notebook';

/** The enquiry form as a "Job sheet" card (W3). Same on the home page and every area page. */
export default function EnquirySection({ eng, first, after, call }: { eng: Engineer; first: string; after: string; call: string }) {
  return (
    <div id="enquiry" className="scroll-mt-24">
      <p className={nbKicker}>Get in touch</p>
      <h2 id="enquiry-h" className={nbH2}>Job sheet</h2>
      <p className="-mt-2 mb-5 max-w-prose text-nb-dim">Tell {first} what you need. You’ll get a text to confirm, and {first} calls back after {after}.</p>
      <div className="overflow-hidden rounded-2xl border-2 border-nb-ink bg-white shadow-sheet">
        <p className="flex justify-between gap-4 bg-nb-ink px-[18px] py-3 font-nb-head text-[20px] leading-none font-extrabold tracking-[0.04em] text-white uppercase">
          Job sheet <span className="text-pipe">No. 0001</span>
        </p>
        <div className="p-[18px]">
          <EnquiryForm slug={eng.slug} first={first} callbackFrom={after} askHeardAbout={isFeatureOn(eng, 'heardAbout')} boilerPhotos={isFeatureOn(eng, 'boilerPhotos')} />
        </div>
      </div>
      <p className="mt-6 text-nb-dim">
        Rather talk? <a href={call} className="font-bold text-nb-ink underline underline-offset-4">Call {displayNumber(eng.businessNumber)}</a> – if {first} can’t answer, leave a message and it goes straight to him.
      </p>
    </div>
  );
}
