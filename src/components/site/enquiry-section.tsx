import type { Engineer } from '@/db/schema';
import { isFeatureOn } from '@/server/features';
import EnquiryForm from '@/components/site/enquiry-form';
import { CallButton } from '@/components/site/buttons';

const eyebrow = 'text-[13px] font-bold uppercase tracking-[0.08em]';
const h2 = 'font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] text-ink md:text-[40px] md:leading-[46px]';

/** "Tell Gary what you need": reassurance + the enquiry form. Same on the home page and every area page. */
export default function EnquirySection({ eng, first, after, call }: { eng: Engineer; first: string; after: string; call: string }) {
  return (
    <section id="enquiry" aria-labelledby="enquiry-h" className="scroll-mt-20">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[0.8fr_1.2fr] md:py-24">
        <div>
          <p className={`${eyebrow} text-primary`}>Get in touch</p>
          <h2 id="enquiry-h" className={`mt-2 ${h2}`}>Tell {first} what you need</h2>
          <p className="mt-4 max-w-prose">Fill in the form and you’ll get a text to confirm. {first} calls back after {after}.</p>
          <div className="mt-6 rounded-lg border border-line bg-paper p-5">
            <p className="font-bold text-ink">Rather talk?</p>
            <p className="mt-1 text-[15px] text-muted">If {first} can’t answer, leave a message – it goes straight to him.</p>
            <CallButton number={eng.businessNumber} href={call} className="mt-4 w-full" />
          </div>
        </div>
        <div className="rounded-xl border border-line bg-paper p-6 shadow-card md:p-8">
          <EnquiryForm slug={eng.slug} first={first} callbackFrom={after} askHeardAbout={isFeatureOn(eng, 'heardAbout')} boilerPhotos={isFeatureOn(eng, 'boilerPhotos')} />
        </div>
      </div>
    </section>
  );
}
