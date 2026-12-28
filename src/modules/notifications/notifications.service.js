import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

export const transport = nodemailer.createTransport(env.SMTP_URL);

/**
 * Sends in the background and never throws, so an email problem cannot undo or slow down the request.
 * Note: one attempt, no retry. Use a job queue if delivery must be guaranteed.
 */
async function send(to, subject, text) {
  try {
    await transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
  } catch (err) {
    // Not err.message: it can contain the recipient's address, and it is empty when the mail server is down.
    console.error(`Email "${subject}" was not sent:`, { code: err.code, responseCode: err.responseCode });
  }
}

const when = (appointment) => `${appointment.date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;

// The reason for the visit is medical information, so emails leave it out.

export const notifyDoctorOfRequest = (appointment) =>
  send(
    appointment.doctorEmail,
    'New appointment request',
    `Hello ${appointment.doctorName},\n\n${appointment.patientName} requested an appointment on ${when(appointment)}.\nLog in to see the details and accept or reject it.`,
  );

export const notifyPatientOfAcceptance = (appointment) =>
  send(
    appointment.patientEmail,
    'Appointment accepted',
    `Hello ${appointment.patientName},\n\n${appointment.doctorName} accepted your appointment on ${when(appointment)}.`,
  );

export const notifyPatientOfRejection = (appointment) =>
  send(
    appointment.patientEmail,
    'Appointment rejected',
    `Hello ${appointment.patientName},\n\n${appointment.doctorName} rejected your appointment request for ${when(appointment)}.\nYou can request another date or doctor.`,
  );
