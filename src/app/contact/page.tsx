import type { Metadata } from "next";
import Link from "@/components/link";
import { Sheet } from "@/components/sheet";
import { PublicPage } from "@/components/site/public-page";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Ask a question, report a problem, or ask about the data ResearchMate holds about you.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <PublicPage current="/contact">
      <Sheet figure={5} title="Contact us" intro="Ask a question, report a problem, or ask about your data. Your message goes to the person who runs this site.">
        <ContactForm />
        <p className="mt-8 max-w-[48ch] text-base">
          Something not working? <Link href="/help#problems" className="font-bold underline underline-offset-4">Common problems</Link> may have the answer.{" "}
          <Link href="/privacy#contact" className="font-bold underline underline-offset-4">What happens to your message</Link> is on the privacy page.
        </p>
      </Sheet>
    </PublicPage>
  );
}
