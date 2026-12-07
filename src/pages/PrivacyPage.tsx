import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "../router/RouterContext";

const COMPANY = "Care In Motion Private Limited";
const SUPPORT_EMAIL = "support@doctorbooked.in";
const POLICY_VERSION = "2026-12-07";
// Fill these in when you have them. A blank value is simply not shown on the page.
const REGISTERED_ADDRESS: string = "";
const GRIEVANCE_OFFICER_NAME: string = "";
const GRIEVANCE_OFFICER_EMAIL: string = "";
const GRIEVANCE_OFFICER_PHONE: string = "";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-base font-semibold text-gray-900 mb-2">{title}</h2>
      {children}
    </section>
  );
}

export default function PrivacyPage() {
  const { goBack } = useRouter();

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-4 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <button type="button" onClick={goBack} className="flex items-center gap-2 text-gray-500 hover:text-gray-700 text-sm">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <span className="text-gray-300">|</span>
          <span className="text-sm font-semibold text-gray-800">Privacy Policy</span>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 py-10">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <div className="mb-8 pb-6 border-b border-gray-100">
            <h1 className="text-2xl font-bold text-gray-900">Privacy Policy</h1>
            <p className="text-sm text-gray-500 mt-2">Version {POLICY_VERSION}</p>
            <p className="text-sm text-gray-600 mt-3">This Privacy Policy explains what personal information Doctor Booked ("we", "us") collects when you use our app and website at doctorbooked.in, why we collect it, who we share it with and what choices you have. Doctor Booked is operated by {COMPANY}.</p>
          </div>

          <div className="space-y-8 text-gray-700 text-sm leading-relaxed">

            <Section title="1. Information we collect">
              <ul className="list-disc pl-5 space-y-1">
                <li><strong>Account information:</strong> your name, email address or phone number, and a password (stored in hashed form). If you sign in with Google, we receive your name and email from Google. We also give you a UHID (a patient number) and record the version of this policy you accepted and when.</li>
                <li><strong>Profile details (optional):</strong> year of birth, area, blood group, gender and preferred language, used to fill in your bookings.</li>
                <li><strong>Bookings:</strong> the patient name, phone number, complaint, age, gender and blood group you enter, the doctor, hospital, date and token, and the payment status.</li>
                <li><strong>Health information:</strong> prescriptions and notes written by your doctor, and, where a hospital records them for you, vitals, nursing notes, lab bookings and reports, and inpatient records. Health information is sensitive, and we use it only to provide care-related services to you and the hospital treating you.</li>
                <li><strong>Insurance and ABHA (optional):</strong> insurance details you add, and your ABHA (Ayushman Bharat Health Account) number if you link it. When you give consent under the Ayushman Bharat Digital Mission (ABDM), we keep a record of that consent.</li>
                <li><strong>Family members (optional):</strong> details of family members you add so you can book for them.</li>
                <li><strong>Location:</strong> your device location when you use a feature that needs it, such as finding nearby hospitals or requesting an ambulance. An ambulance request stores your pickup address, landmark and coordinates.</li>
                <li><strong>Voice:</strong> doctors can dictate prescriptions, and that audio is sent to Groq to be turned into text. The patient chatbot can use your phone's speech recognition. Depending on your phone, that service may process the audio on the device or with its provider (usually Google). Using voice is optional.</li>
                <li><strong>Payments:</strong> payments are handled by Razorpay. We receive the order ID, payment ID and confirmation, and never your card, UPI or bank details.</li>
                <li><strong>Device and diagnostics:</strong> push notification tokens (Firebase), and error and performance reports (Sentry) that may include technical details about your device and the screen you were on.</li>
              </ul>
            </Section>

            <Section title="2. How we use your information">
              <ul className="list-disc pl-5 space-y-1">
                <li>To create and secure your account and verify your phone or email.</li>
                <li>To book appointments, manage queue tokens and show your history.</li>
                <li>To send booking confirmations, queue updates and one-time codes by push notification, WhatsApp, SMS and email.</li>
                <li>To process payments and refunds.</li>
                <li>To let hospitals and doctors provide your care, including prescriptions, lab tests and admissions.</li>
                <li>To show nearby hospitals and handle ambulance requests.</li>
                <li>To answer your questions through the chatbot, and to fix problems and keep the service working.</li>
              </ul>
              <p className="mt-2">We do not sell your personal information, and we do not use it for advertising.</p>
            </Section>

            <Section title="3. Who we share it with">
              <p>We share information only with the following, and only as far as needed for the purpose given:</p>
              <ul className="list-disc pl-5 space-y-1 mt-2">
                <li><strong>The hospital, clinic or doctor you book with.</strong> They see your name, phone number and booking details, and they create the clinical records for your visit.</li>
                <li><strong>Razorpay</strong>: payments and refunds.</li>
                <li><strong>Google and Firebase</strong>: sign-in, push notifications, Google Maps, Google Translate and Google Fonts. Google may also process your speech if you use your phone's speech recognition.</li>
                <li><strong>Supabase</strong>: our database hosting.</li>
                <li><strong>MSG91, WhatsApp and Resend</strong>: sending one-time codes, booking messages and password reset emails.</li>
                <li><strong>Groq</strong>: turning doctors' dictated prescriptions into text.</li>
                <li><strong>Google Gemini</strong>: answering what you type or say to the patient chatbot.</li>
                <li><strong>Sentry</strong>: error and performance monitoring.</li>
                <li><strong>OpenStreetMap (Nominatim)</strong>: turning your coordinates into an address.</li>
                <li><strong>ABDM and linked health services</strong>: only when you choose to link your ABHA or share records.</li>
              </ul>
              <p className="mt-2">Some of these providers may process information outside India. We may also disclose information when the law requires it.</p>
            </Section>

            <Section title="4. Cookies and similar technologies">
              <p>We store a login session and your preferences in your browser or app storage so you stay signed in. Some services we use, such as Google Translate, Google Sign-In, Google Maps, Razorpay and Sentry, may set their own cookies or use similar technologies. You can clear or block these in your browser settings, but parts of the service may stop working.</p>
            </Section>

            <Section title="5. How long we keep it">
              <ul className="list-disc pl-5 space-y-1">
                <li>We keep your account details while your account is active.</li>
                <li>When you delete your account, we remove or anonymise your personal details as described on the <a href="/delete-account" className="text-teal-700 underline">Delete Account</a> page.</li>
                <li>Clinical records created by hospitals, such as prescriptions, stay with the hospital without your name for as long as it must keep medical records under applicable law.</li>
                <li>Booking and payment records are kept, without your name or phone number, for accounting and refunds. Razorpay may keep payment records separately as Indian financial regulations require.</li>
              </ul>
            </Section>

            <Section title="6. Your choices and rights">
              <ul className="list-disc pl-5 space-y-1">
                <li>View and correct your details in <strong>My Profile</strong>.</li>
                <li>Delete your account yourself in <strong>My Profile</strong>, at the bottom of the page.</li>
                <li>Withdraw your consent by deleting your account or by contacting us. Withdrawing consent may stop parts of the service from working.</li>
                <li>Turn off location or notifications in your device settings, and choose not to use voice features.</li>
                <li>Ask a question or raise a complaint using the contact details below. You also have the rights Indian law gives you over your personal data.</li>
              </ul>
            </Section>

            <Section title="7. Children and family members">
              <p>Doctor Booked accounts are for people aged 18 or over. You can add family members, including children, to book for them. By doing so you confirm that you are their parent or legal guardian, or that they have agreed. We use their details only to book and manage their care.</p>
            </Section>

            <Section title="8. Security">
              <p>Data travels over encrypted (HTTPS) connections, passwords are stored in hashed form, and access to patient information is limited to the people who need it. No online service is completely secure, so please keep your password private.</p>
            </Section>

            <Section title="9. Changes to this policy">
              <p>We may update this policy. The version number above changes when we do, and we will tell you in the app if a change is significant.</p>
            </Section>

            <Section title="10. Contact and grievances">
              <p><strong>{COMPANY}</strong> (Doctor Booked)</p>
              {REGISTERED_ADDRESS && <p><strong>Address:</strong> {REGISTERED_ADDRESS}</p>}
              <p><strong>Support:</strong> <a href={"mailto:" + SUPPORT_EMAIL} className="text-teal-700 underline">{SUPPORT_EMAIL}</a></p>
              {GRIEVANCE_OFFICER_NAME && <p><strong>Grievance Officer:</strong> {GRIEVANCE_OFFICER_NAME}</p>}
              {GRIEVANCE_OFFICER_EMAIL && <p><strong>Grievance email:</strong> <a href={"mailto:" + GRIEVANCE_OFFICER_EMAIL} className="text-teal-700 underline">{GRIEVANCE_OFFICER_EMAIL}</a></p>}
              {GRIEVANCE_OFFICER_PHONE && <p><strong>Grievance phone:</strong> {GRIEVANCE_OFFICER_PHONE}</p>}
              <p><strong>Website:</strong> doctorbooked.in</p>

              <h2 id="account-deletion" className="text-base font-bold text-gray-900 mt-6 mb-3">Account Deletion</h2>
              <p>You can delete your Doctor Booked account yourself in <strong>My Profile</strong>. If you cannot log in, email <a href={"mailto:" + SUPPORT_EMAIL} className="text-teal-700 underline">{SUPPORT_EMAIL}</a> with the subject "Delete My Account", from the email address or about the phone number on your account, and we will process it within 7 business days. See the <a href="/delete-account" className="text-teal-700 underline">Delete Account</a> page for what is deleted and what is kept.</p>
            </Section>

          </div>
        </div>
      </div>
    </div>
  );
}
