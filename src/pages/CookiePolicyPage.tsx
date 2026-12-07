import { ArrowLeft } from "lucide-react";
import { useRouter } from "../router/RouterContext";

export default function CookiePolicyPage() {
  const { goBack } = useRouter();
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-4 py-4 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <button type="button" onClick={goBack} className="flex items-center gap-2 text-gray-500 hover:text-gray-700 text-sm">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <span className="text-gray-300">|</span>
          <span className="text-sm font-semibold text-gray-800">Cookie Policy</span>
        </div>
      </header>
      <div className="max-w-3xl mx-auto px-4 py-10">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-sm text-gray-700 leading-relaxed space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">Cookie Policy</h1>
          <p>Doctor Booked uses cookies and browser storage only to make the service work.</p>
          <h2 className="text-base font-semibold text-gray-900">What we store</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Your login session, so you stay signed in.</li>
            <li>Your preferences, such as language and whether you have seen the intro.</li>
          </ul>
          <h2 className="text-base font-semibold text-gray-900">Third-party services</h2>
          <p>Google Sign-In, Google Maps, Google Translate, Razorpay and Sentry may set their own cookies or use similar technologies.</p>
          <h2 className="text-base font-semibold text-gray-900">What we do not do</h2>
          <p>We do not use advertising cookies and we do not sell your data.</p>
          <h2 className="text-base font-semibold text-gray-900">Your choices</h2>
          <p>You can clear or block cookies in your browser settings. Some parts of the service may then stop working.</p>
          <p>Questions? Email <a href="mailto:support@doctorbooked.in" className="text-teal-700 underline">support@doctorbooked.in</a>.</p>
        </div>
      </div>
    </div>
  );
}