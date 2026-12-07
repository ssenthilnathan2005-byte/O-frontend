import React from "react";

export default function DeleteAccountPage() {
  return (
    <div style={{ maxWidth: 600, margin: "40px auto", padding: "0 20px", fontFamily: "sans-serif", lineHeight: 1.6 }}>
      <h1>Delete Your Account</h1>
      <p>You can delete your Doctor Booked account yourself, from inside the app.</p>
      <h2>How to delete your account</h2>
      <ol>
        <li>Open the Doctor Booked app and log in.</li>
        <li>Go to <strong>My Profile</strong> and scroll to the bottom.</li>
        <li>Tap <strong>Delete my account</strong>, enter your password (leave it empty if you signed in with Google), type <strong>DELETE</strong> and confirm.</li>
      </ol>
      <p>Deletion happens immediately. You cannot delete your account while you have an upcoming appointment, lab test or ambulance request. Cancel it or wait until it is finished first.</p>
      <p>If you cannot log in, email <a href="mailto:support@doctorbooked.in">support@doctorbooked.in</a> with the subject <strong>"Delete My Account"</strong>, from the email address or about the phone number on your account. We will process the request within 7 business days.</p>
      <h2>What is deleted</h2>
      <ul>
        <li>Your name, phone number, email and password</li>
        <li>Your year of birth, area, blood group and gender</li>
        <li>Your ABHA link, family members, insurance details and notification settings</li>
        <li>The name, phone number and address stored on your bookings, lab tests and ambulance requests</li>
      </ul>
      <h2>What is kept</h2>
      <ul>
        <li>Prescriptions, consultations and other hospital clinical records, without your name. They stay with the hospital that created them, for as long as that hospital must keep medical records.</li>
        <li>Booking and payment records (dates, amounts and payment references) that are needed for accounting and refunds, without your name or phone number.</li>
        <li>Your UHID number, because hospital records are filed under it, and a record that you gave consent.</li>
      </ul>
      <p>After deletion nobody can log in to the account.</p>
      <p>For any questions, contact us at <a href="mailto:support@doctorbooked.in">support@doctorbooked.in</a>.</p>
    </div>
  );
}