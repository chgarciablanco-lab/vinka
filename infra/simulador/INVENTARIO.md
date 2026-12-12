# Inventario de VINKA para el simulador

Generado con `node infra/simulador/inventario.cjs` (no editar a mano). Excluye VINKA Empleo solo en el sentido de que el
simulador no debe usar las pantallas de postulantes con cuenta; aquí se listan todas para que se sepa cuáles evitar.

- Rutas: 98 · Funciones RPC usadas por la web: 234 · Tablas leídas directamente: 40 · Selectores `data-testid`: 28
- Selectores estables: `data-testid` en kebab-case por área (`admin-privacy-item`, `load-error`, `sim-banner`). Para pedir uno nuevo, abrir un issue `necesita-gancho`.
- Preferir selectores por rol y texto visible (getByRole, getByText) cuando no exista `data-testid`; los textos de la app están en español de Chile.

## Rutas (en el orden de App.jsx; la columna «bloque» es la condición o comentario anterior)

| Ruta | Pantalla | Bloque |
|---|---|---|
| `*` | NewPassword | recuperar contraseña |
| `/ingresar` | Login | sin sesión (portadas, ingreso, enlaces públicos) |
| `/recuperar` | Forgot | sin sesión (portadas, ingreso, enlaces públicos) |
| `/registro/candidato` | SignupCandidate | sin sesión (portadas, ingreso, enlaces públicos) |
| `/registro/empresa` | SignupCompany | sin sesión (portadas, ingreso, enlaces públicos) |
| `/confirmar` | CheckEmail | sin sesión (portadas, ingreso, enlaces públicos) |
| `*` | Navigate | sin sesión (portadas, ingreso, enlaces públicos) |
| `*` | ForcePassword | cambio de contraseña obligatorio |
| `*` | AdminAccount | asesor/a (consultor) |
| `*` | AdvisorTerms | asesor/a (consultor) |
| `/` | WithNav | asesor/a (consultor) |
| `/asesorias` | WithNav | asesor/a (consultor) |
| `/comunidad` | WithNav | asesor/a (consultor) |
| `/chats` | ChatsHub | asesor/a (consultor) |
| `/chats/:id` | ChatsSplit | asesor/a (consultor) |
| `/equipo` | WithNav | asesor/a (consultor) |
| `/cuenta` | WithNav | asesor/a (consultor) |
| `/avisos` | Notifications | asesor/a (consultor) |
| `/oportunidades` | WithNav | asesor/a (consultor) |
| `/captaciones` | WithNav | asesor/a (consultor) |
| `/autorizaciones` | WithNav | asesor/a (consultor) |
| `/beneficios` | WithNav | asesor/a (consultor) |
| `/modo/:m` | OldMode | asesor/a (consultor) |
| `/vacantes/:id/proceso` | Pipeline | asesor/a (consultor) |
| `/vacantes/:job/candidato/:cid` | CandidateDetail | asesor/a (consultor) |
| `/vacantes` | WithNav | asesor/a (consultor) |
| `*` | Navigate | asesor/a (consultor) |
| `/` | WithNav | administración de VINKA |
| `/asesorias` | WithNav | administración de VINKA |
| `/postulantes` | WithNav | administración de VINKA |
| `/usuarios-empresas` | WithNav | administración de VINKA |
| `/equipo-vinka` | WithNav | administración de VINKA |
| `/asesores` | WithNav | administración de VINKA |
| `/comunidad` | WithNav | administración de VINKA |
| `/promociones` | WithNav | administración de VINKA |
| `/verificar` | WithNav | administración de VINKA |
| `/empresas` | WithNav | administración de VINKA |
| `/denuncias` | WithNav | administración de VINKA |
| `/sugerencias` | WithNav | administración de VINKA |
| `/solicitudes-datos` | WithNav | administración de VINKA |
| `/informes-simulacion` | WithNav | administración de VINKA |
| `/conversacion-asistentes` | WithNav | administración de VINKA |
| `/cuenta` | WithNav | administración de VINKA |
| `/admin` | Navigate | administración de VINKA |
| `/avisos` | Notifications | administración de VINKA |
| `*` | Navigate | administración de VINKA |
| `*` | Onboarding | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/` | WithNav | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/intereses` | WithNav | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/propuestas` | Proposals | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/vacante/:id` | JobView | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/chats` | ChatsSplit | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/chats/:id` | ChatsSplit | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/chats/:id/agendar` | BookInterview | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/ofertas/:id` | Offer | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/avisos` | Notifications | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/perfil` | WithNav | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/cuenta` | WithNav | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/perfil/laboral` | EditStep | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/perfil/preferencias` | EditStep | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/perfil/presentacion` | EditStep | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/asesoria` | Advisory | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/visibilidad` | Visibility | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/admin` | Admin | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `*` | Navigate | postulante con cuenta (VINKA Empleo: fuera del simulador) |
| `/admin` | Admin | cuenta de empresa sin empresa |
| `*` | CompanyMissing | cuenta de empresa sin empresa |
| `/` | WithNav | empresa o consultora (VINKA ATS) |
| `/vacantes/nueva` | JobForm | empresa o consultora (VINKA ATS) |
| `/vacantes/:id` | JobForm | empresa o consultora (VINKA ATS) |
| `/vacantes/:id/candidatos` | JobCandidates | empresa o consultora (VINKA ATS) |
| `/vacantes/:id/externos` | ExternalApplicants | empresa o consultora (VINKA ATS) |
| `/vacantes/:id/proceso` | Pipeline | empresa o consultora (VINKA ATS) |
| `/vacantes/:id/comparar` | Compare | empresa o consultora (VINKA ATS) |
| `/automatizaciones` | Automations | empresa o consultora (VINKA ATS) |
| `/plan` | Plan | empresa o consultora (VINKA ATS) |
| `/clientes` | Clients | empresa o consultora (VINKA ATS) |
| `/vacantes/:id/destacar` | Promote | empresa o consultora (VINKA ATS) |
| `/vacantes/:job/candidato/:cid` | CandidateDetail | empresa o consultora (VINKA ATS) |
| `/vacantes/:job/externo/:eid` | CandidateDetail | empresa o consultora (VINKA ATS) |
| `/talento` | WithNav | empresa o consultora (VINKA ATS) |
| `/reportes` | Reports | empresa o consultora (VINKA ATS) |
| `/pendientes/sin-avanzar` | StaleList | empresa o consultora (VINKA ATS) |
| `/pendientes/guardadas` | SavedList | empresa o consultora (VINKA ATS) |
| `/evaluaciones` | WithNav | empresa o consultora (VINKA ATS) |
| `/evaluaciones/:id` | AssessmentPage | empresa o consultora (VINKA ATS) |
| `/plantillas` | Templates | empresa o consultora (VINKA ATS) |
| `/equipo` | Team | empresa o consultora (VINKA ATS) |
| `/ofertas/:id` | Offer | empresa o consultora (VINKA ATS) |
| `/importar/vacantes` | ImportJobs | empresa o consultora (VINKA ATS) |
| `/chats` | ChatsSplit | empresa o consultora (VINKA ATS) |
| `/chats/:id` | ChatsSplit | empresa o consultora (VINKA ATS) |
| `/vitrina` | WithNav | empresa o consultora (VINKA ATS) |
| `/cuenta` | WithNav | empresa o consultora (VINKA ATS) |
| `/agenda` | WithNav | empresa o consultora (VINKA ATS) |
| `/avisos` | Notifications | empresa o consultora (VINKA ATS) |
| `/admin` | Admin | empresa o consultora (VINKA ATS) |
| `*` | Navigate | empresa o consultora (VINKA ATS) |

## Funciones RPC que usa la web

| RPC | Archivos |
|---|---|
| `accept_advisor_terms` | pages/advisor/Advisor.jsx |
| `accept_invitation` | pages/Invitation.jsx |
| `accept_legal` | components/LegalUpdate.jsx |
| `accept_member_invite` | pages/company/TeamPages.jsx |
| `add_job_pick` | components/Dossier.jsx |
| `add_service_log` | components/Dossier.jsx |
| `add_slots` | pages/company/Agenda.jsx |
| `admin_activate_promotion` | pages/admin/Admin.jsx |
| `admin_add_staff` | pages/admin/Admin.jsx |
| `admin_advisor_profiles` | pages/admin/Admin.jsx |
| `admin_advisors` | pages/admin/Admin.jsx |
| `admin_assign_check` | pages/admin/Admin.jsx |
| `admin_assign_request` | pages/admin/Admin.jsx |
| `admin_authorize_rut` | pages/admin/Admin.jsx |
| `admin_auto_verified_ok` | components/Network.jsx |
| `admin_candidate_detail` | pages/admin/Admin.jsx |
| `admin_candidates` | pages/admin/Admin.jsx |
| `admin_capture_annul` | components/Network.jsx |
| `admin_company_team` | pages/admin/Admin.jsx |
| `admin_company_users` | pages/admin/Admin.jsx |
| `admin_contribution_resolve` | components/Attribution.jsx |
| `admin_contributions` | components/Attribution.jsx |
| `admin_create_advisor` | pages/admin/Admin.jsx |
| `admin_create_advisor_workspace` | pages/admin/Admin.jsx |
| `admin_feedback` | pages/admin/Admin.jsx |
| `admin_mark_quote_replied` | pages/admin/Admin.jsx |
| `admin_overview` | pages/admin/Admin.jsx |
| `admin_privacy_request_update` | pages/admin/Admin.jsx |
| `admin_privacy_requests` | pages/admin/Admin.jsx |
| `admin_privacy_resend` | pages/admin/Admin.jsx |
| `admin_promo_config` | pages/admin/Admin.jsx |
| `admin_promotions` | pages/admin/Admin.jsx |
| `admin_propose_advisor` | pages/admin/Admin.jsx |
| `admin_record_payment` | pages/admin/Admin.jsx |
| `admin_remove_staff` | pages/admin/Admin.jsx |
| `admin_reply_quote` | pages/admin/Admin.jsx |
| `admin_reset_advisor_password` | pages/admin/Admin.jsx |
| `admin_resolve_errors` | pages/admin/Admin.jsx |
| `admin_revenue` | pages/admin/Admin.jsx |
| `admin_review_moderate` | components/AdvisorProfile.jsx |
| `admin_review_request` | pages/admin/Admin.jsx |
| `admin_reviews` | components/AdvisorProfile.jsx |
| `admin_service_requests` | pages/admin/Admin.jsx |
| `admin_sessions` | pages/admin/Admin.jsx |
| `admin_set_plan` | pages/admin/Admin.jsx |
| `admin_set_promotion` | pages/admin/Admin.jsx |
| `admin_set_staff_level` | pages/admin/Admin.jsx |
| `admin_set_suspended` | pages/admin/Admin.jsx |
| `admin_update_feedback` | pages/admin/Admin.jsx |
| `admin_update_quote` | pages/admin/Admin.jsx |
| `admin_update_service_request` | pages/admin/Admin.jsx |
| `admin_upsert_service` | pages/admin/Admin.jsx |
| `advisor_create_workspace` | pages/advisor/Hub.jsx |
| `advisor_credited_hires` | components/Attribution.jsx |
| `advisor_deliver` | pages/advisor/Advisor.jsx |
| `advisor_directory` | components/AdvisorProfile.jsx |
| `advisor_mark_read` | lib/advisorUnread.js |
| `advisor_profile_save` | components/AdvisorProfile.jsx |
| `advisor_requests` | pages/advisor/Advisor.jsx, pages/advisor/Hub.jsx |
| `advisor_reviews_public` | components/AdvisorProfile.jsx |
| `advisor_search_jobs` | components/Dossier.jsx |
| `advisor_set_accepting` | components/AdvisorProfile.jsx |
| `advisor_unread` | lib/advisorUnread.js |
| `advisors_for_job` | components/Attribution.jsx |
| `approve_job` | pages/company/Company.jsx |
| `approve_offer` | pages/company/CandidateDetail.jsx |
| `available_slots` | pages/candidate/BookInterview.jsx |
| `book_slot` | pages/candidate/BookInterview.jsx |
| `bulk_pipeline` | pages/company/Pipeline.jsx |
| `cancel_interview` | components/InterviewCard.jsx |
| `cancel_member_invite` | pages/company/TeamPages.jsx |
| `cancel_service_request` | pages/candidate/Advisory.jsx |
| `candidate_job_detail` | pages/candidate/JobView.jsx |
| `candidate_video_path` | pages/company/CandidateDetail.jsx, pages/company/Company.jsx |
| `candidates_for_job` | pages/company/Company.jsx |
| `capture_register_prospect` | components/Network.jsx |
| `checkout_pay` | components/Checkout.jsx |
| `checkout_quote` | components/Checkout.jsx |
| `collab_decide` | pages/community/Community.jsx |
| `collab_inbox` | pages/advisor/Hub.jsx |
| `collab_remove` | pages/community/Community.jsx |
| `collab_request_answer` | components/Network.jsx |
| `collab_request_create` | components/Network.jsx |
| `collab_send` | pages/community/Community.jsx |
| `collab_suggest` | pages/community/Community.jsx |
| `collab_suggestions_for_job` | pages/community/Community.jsx, pages/company/Pipeline.jsx |
| `collab_task_create` | pages/community/Community.jsx |
| `collab_task_done` | pages/community/Community.jsx |
| `collab_task_list` | pages/community/Community.jsx |
| `collab_thread` | pages/community/Community.jsx |
| `community_feed` | pages/community/Community.jsx |
| `community_post` | pages/community/Community.jsx |
| `company_agenda` | components/ExtInterview.jsx, pages/company/Agenda.jsx |
| `company_ext_agenda` | pages/company/Agenda.jsx |
| `company_plan` | pages/company/Company.jsx, pages/company/Plan.jsx |
| `company_report` | pages/company/Reports.jsx |
| `company_stats` | pages/company/Company.jsx |
| `company_todo` | components/TodoBlock.jsx |
| `complete_interview` | components/InterviewCard.jsx |
| `consultancy_clients` | pages/company/Clients.jsx |
| `contribution_confirm` | components/Attribution.jsx |
| `contribution_dispute` | components/Attribution.jsx |
| `copy_external_to_job` | pages/company/CandidateDetail.jsx, pages/company/Talent.jsx |
| `create_client_company` | pages/company/Clients.jsx |
| `delete_my_cv` | components/MyCv.jsx |
| `delete_slot` | pages/company/Agenda.jsx |
| `disc_answer` | pages/TestDisc.jsx |
| `disc_begin` | pages/TestDisc.jsx |
| `disc_open` | pages/TestDisc.jsx |
| `disc_submit` | pages/TestDisc.jsx |
| `email_channel` | lib/emailChannel.js |
| `email_offer` | pages/candidate/Offer.jsx |
| `eval_list` | pages/assessments/Assessments.jsx |
| `export_my_data` | pages/Account.jsx |
| `ext_interview_cancel` | components/ExtInterview.jsx |
| `ext_interview_propose` | components/ExtInterview.jsx |
| `ext_interviews_for` | components/ExtInterview.jsx |
| `ext_offer_send` | pages/company/CandidateDetail.jsx |
| `ext_offers_for` | components/ExtOffer.jsx |
| `ext_status_rotate` | components/ExtStatus.jsx |
| `external_detail` | pages/company/CandidateDetail.jsx, pages/company/Compare.jsx |
| `funnel_metrics` | components/Attribution.jsx |
| `get_capture_invite` | components/Network.jsx |
| `get_invitation` | pages/Invitation.jsx |
| `get_member_invite` | pages/company/TeamPages.jsx |
| `hire_attribution` | components/Attribution.jsx |
| `invite_external` | pages/company/CandidateDetail.jsx, pages/company/ImportPages.jsx |
| `invite_member` | pages/company/TeamPages.jsx |
| `invite_to_job` | pages/company/Talent.jsx |
| `invite_to_schedule` | pages/Chats.jsx |
| `job_collab_info` | pages/advisor/Hub.jsx, pages/community/Community.jsx |
| `job_feed` | pages/candidate/Explore.jsx |
| `job_invite_advisor` | components/Attribution.jsx |
| `job_photos` | components/CompanyPhotos.jsx |
| `job_pipeline` | pages/company/Pipeline.jsx |
| `job_promotions` | pages/company/Promote.jsx |
| `job_set_network` | components/Network.jsx |
| `log_client_error` | components/ErrorBoundary.jsx |
| `log_views` | pages/candidate/Explore.jsx |
| `mark_all_notices_read` | pages/Notifications.jsx |
| `mark_chat_read` | lib/unread.js |
| `mark_match_seen` | components/MatchWatcher.jsx, pages/Chats.jsx |
| `mark_notifications_read` | pages/Notifications.jsx |
| `match_update` | pages/Chats.jsx |
| `my_admin_level` | pages/admin/Admin.jsx |
| `my_advisor_profile` | components/AdvisorProfile.jsx |
| `my_advisor_reviews` | components/AdvisorProfile.jsx |
| `my_calendar_token` | components/CalendarSync.jsx |
| `my_collaborations` | pages/advisor/Hub.jsx, pages/community/Community.jsx |
| `my_companies` | lib/auth.jsx |
| `my_contributions` | components/Attribution.jsx |
| `my_deletion_check` | pages/Account.jsx |
| `my_interests` | pages/candidate/Interests.jsx |
| `my_interviews` | pages/Chats.jsx, pages/candidate/BookInterview.jsx, pages/candidate/Interests.jsx |
| `my_matches` | components/MatchWatcher.jsx, pages/Chats.jsx, pages/candidate/BookInterview.jsx, pages/candidate/Interests.jsx |
| `my_onboarding` | components/FirstSteps.jsx |
| `my_payment_receipts` | components/Checkout.jsx |
| `my_privacy_requests` | pages/Account.jsx |
| `my_profile_promotion` | pages/candidate/Visibility.jsx |
| `my_proposable_candidates` | components/Attribution.jsx |
| `my_proposals` | components/Attribution.jsx |
| `my_report_usage` | pages/company/Plan.jsx |
| `my_reviews` | pages/candidate/Advisory.jsx |
| `my_unread` | lib/unread.js |
| `network_dismiss` | components/Network.jsx |
| `offer_history` | pages/company/CandidateDetail.jsx |
| `offer_letter` | pages/candidate/Offer.jsx |
| `onboarding_mark` | components/FirstSteps.jsx, components/Network.jsx |
| `password_changed` | pages/advisor/Advisor.jsx |
| `pipeline_move` | pages/company/CandidateDetail.jsx, pages/company/Pipeline.jsx |
| `presence` | lib/presence.js |
| `privacy_mark_seen` | pages/Account.jsx |
| `privacy_request_create` | pages/Account.jsx |
| `promo_track` | lib/promo.jsx |
| `proposal_answer` | components/Attribution.jsx |
| `proposal_create` | components/Attribution.jsx |
| `public_apply` | pages/PublicJobs.jsx |
| `public_eval_consent` | pages/PublicConsent.jsx |
| `public_eval_consent_respond` | pages/PublicConsent.jsx |
| `public_ext_interview` | pages/PublicInterview.jsx |
| `public_ext_interview_respond` | pages/PublicInterview.jsx |
| `public_ext_offer` | pages/PublicOffer.jsx |
| `public_ext_offer_respond` | pages/PublicOffer.jsx |
| `public_ext_status` | pages/PublicStatus.jsx |
| `public_ext_status_path` | components/StatusLink.jsx |
| `public_featured_jobs` | pages/auth/Welcome.jsx, pages/landing/EmpleoLanding.jsx |
| `public_privacy_request` | pages/PublicStatus.jsx |
| `public_privacy_seen` | pages/PublicStatus.jsx |
| `public_recent_jobs` | pages/landing/EmpleoLanding.jsx |
| `register_cv` | lib/files.js |
| `remove_member` | pages/company/TeamPages.jsx |
| `rep_auth_answer` | components/Network.jsx |
| `rep_auth_request` | components/Network.jsx |
| `rep_auth_revoke` | components/Network.jsx |
| `request_answer_proposal` | pages/candidate/Advisory.jsx |
| `request_career_service` | pages/candidate/Advisory.jsx |
| `request_change_advisor` | pages/candidate/Advisory.jsx |
| `request_cvs` | components/Dossier.jsx |
| `request_plan_change` | pages/company/Plan.jsx |
| `request_promotion` | pages/candidate/Visibility.jsx, pages/company/Promote.jsx |
| `reset_calendar_token` | components/CalendarSync.jsx |
| `respond_offer` | pages/candidate/Offer.jsx |
| `review_reply` | components/AdvisorProfile.jsx |
| `review_report` | components/AdvisorProfile.jsx |
| `review_submit` | components/AdvisorProfile.jsx |
| `save_service_session` | components/Dossier.jsx |
| `send_offer` | pages/company/CandidateDetail.jsx |
| `send_service_message` | components/ServiceChat.jsx |
| `send_team_note` | components/Dossier.jsx |
| `service_deadline` | components/Dossier.jsx |
| `service_progress` | components/Dossier.jsx, pages/advisor/Advisor.jsx |
| `set_away` | components/Presence.jsx |
| `set_company_kind` | pages/company/Clients.jsx |
| `set_company_logo` | pages/company/Company.jsx |
| `set_company_photos` | components/CompanyPhotos.jsx |
| `set_email_notifications` | pages/Notifications.jsx |
| `set_job_pick_status` | components/Dossier.jsx |
| `set_member_role` | pages/company/TeamPages.jsx |
| `set_show_online` | components/Presence.jsx |
| `sim_chat_list` | pages/admin/SimChat.jsx |
| `sim_chat_post_christian` | pages/admin/SimChat.jsx |
| `stage_times` | pages/company/Reports.jsx |
| `stop_promotion` | pages/candidate/Visibility.jsx, pages/company/Promote.jsx |
| `subject_detail` | pages/company/CandidateDetail.jsx, pages/company/Compare.jsx |
| `submit_feedback` | pages/Help.jsx |
| `submit_quote` | pages/Quote.jsx |
| `talent_pool` | pages/company/Talent.jsx |
| `team_members` | pages/company/TeamPages.jsx |
| `team_notes_list` | components/Dossier.jsx |
| `touch_presence` | components/Presence.jsx, lib/presence.js |
| `transfer_company_ownership` | pages/company/TeamPages.jsx |
| `update_my_name` | pages/Account.jsx |
| `vinka_team` | pages/admin/Admin.jsx |
| `withdraw_offer` | pages/company/CandidateDetail.jsx |

## Tablas que la web lee o escribe directamente (con RLS)

| Tabla | Archivos |
|---|---|
| `admins` | lib/auth.jsx |
| `advisors` | lib/auth.jsx |
| `asesorias` | components/ServiceChat.jsx |
| `candidate_job_actions` | pages/candidate/Explore.jsx, pages/candidate/Interests.jsx, pages/candidate/JobView.jsx |
| `candidate_notes` | pages/company/CandidateDetail.jsx |
| `candidate_profiles` | lib/auth.jsx, pages/Account.jsx, pages/candidate/ProfileSteps.jsx |
| `candidate_tags` | pages/company/CandidateDetail.jsx |
| `career_services` | pages/admin/Admin.jsx, pages/auth/Welcome.jsx, pages/candidate/Advisory.jsx, pages/landing/EmpleoLanding.jsx |
| `companies` | lib/auth.jsx, pages/admin/Admin.jsx, pages/company/Agenda.jsx, pages/company/Automations.jsx, pages/company/Company.jsx |
| `company_candidate_actions` | pages/company/Company.jsx |
| `company_invites` | pages/company/TeamPages.jsx |
| `cv_files` | components/MyCv.jsx |
| `cvs` | components/MyCv.jsx, lib/files.js |
| `evaluaciones` | lib/annex.js, pages/assessments/Assessments.jsx |
| `evaluations` | pages/company/CandidateDetail.jsx |
| `external_applicants` | pages/company/Company.jsx, pages/company/ImportPages.jsx |
| `feedback` | pages/Help.jsx |
| `informes` | pages/admin/SimReports.jsx |
| `jobs` | components/Network.jsx, components/Screening.jsx, pages/advisor/Hub.jsx, pages/community/Community.jsx, pages/company/Agenda.jsx, pages/company/CandidateDetail.jsx, pages/company/Company.jsx, pages/company/ImportPages.jsx, pages/company/Talent.jsx |
| `logos` | components/OfferLetter.jsx, pages/company/Company.jsx |
| `matches` | components/MatchWatcher.jsx, pages/candidate/Explore.jsx, pages/candidate/Interests.jsx, pages/company/Company.jsx |
| `message_templates` | pages/company/Automations.jsx, pages/company/Pipeline.jsx, pages/company/TeamPages.jsx |
| `messages` | pages/Chats.jsx |
| `notifications` | components/Bell.jsx, pages/Notifications.jsx |
| `offers` | pages/Chats.jsx, pages/candidate/Interests.jsx |
| `plans` | pages/Quote.jsx, pages/admin/Admin.jsx, pages/auth/Welcome.jsx, pages/landing/AtsLanding.jsx |
| `profiles` | lib/auth.jsx |
| `promo_products` | pages/auth/Welcome.jsx |
| `promotions` | pages/company/Company.jsx |
| `push_subscriptions` | lib/push.js |
| `quote_requests` | pages/admin/Admin.jsx |
| `reports` | pages/Chats.jsx, pages/admin/Admin.jsx |
| `service_job_picks` | components/Dossier.jsx |
| `service_logs` | components/Dossier.jsx |
| `service_messages` | components/ServiceChat.jsx |
| `service_requests` | pages/candidate/Advisory.jsx |
| `service_sessions` | components/Dossier.jsx |
| `stage_rules` | pages/company/Automations.jsx |
| `videos` | pages/candidate/ProfileSteps.jsx, pages/company/CandidateDetail.jsx, pages/company/Company.jsx |
| `x` | lib/supabase.js |

## Selectores data-testid

| data-testid | Archivos |
|---|---|
| `admin-privacy` | pages/admin/Admin.jsx |
| `admin-privacy-item` | pages/admin/Admin.jsx |
| `ai-note` | pages/company/Pipeline.jsx |
| `annex-partial` | pages/assessments/Assessments.jsx |
| `comm-status` | pages/admin/Admin.jsx |
| `consent-ok` | pages/assessments/Assessments.jsx |
| `consent-panel` | pages/assessments/Assessments.jsx |
| `consent-terms` | pages/PublicConsent.jsx |
| `delivery-note` | components/ExtInterview.jsx |
| `demo-share` | components/ExtStatus.jsx |
| `ext-interview` | components/ExtInterview.jsx |
| `ext-offer` | components/ExtOffer.jsx |
| `ext-status` | components/ExtStatus.jsx |
| `legal-update` | components/LegalUpdate.jsx |
| `load-error` | components/LoadError.jsx |
| `my-data` | pages/Account.jsx |
| `privacy-list` | components/PrivacyRequest.jsx |
| `privacy-loading` | pages/Account.jsx |
| `privacy-notice` | components/StatusLink.jsx |
| `sim-banner` | components/SimBanner.jsx |
| `sim-chat` | pages/admin/SimChat.jsx |
| `sim-chat-item` | pages/admin/SimChat.jsx |
| `sim-chat-list` | pages/admin/SimChat.jsx |
| `sim-reports` | pages/admin/SimReports.jsx |
| `sim-shortcuts` | pages/admin/Admin.jsx |
| `tus-datos` | pages/PublicStatus.jsx |
| `video-consent` | pages/candidate/ProfileSteps.jsx |
| `video-consent-pending` | pages/candidate/ProfileSteps.jsx |

## Funciones del simulador (solo clave de servicio)

`sim_run`, `sim_journal_begin`, `sim_journal_retry`, `sim_journal_finish`, `sim_opinion_upsert`, `sim_opinions`, `sim_metrics` — ver `infra/simulador/sim_schema.sql`.

## Tareas programadas (pg_cron) que corren solas en el simulador

Ver `select jobname, schedule from cron.job` en el proyecto del simulador (16 tareas, idénticas a producción).
