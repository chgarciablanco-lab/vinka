import { Link, useParams } from 'react-router-dom'
import { Screen, TopBar } from '../components/ui'
import { LEGAL_VERSION, LEGAL_DATE } from '../lib/legal'

// Textos legales de VINKA. Marco: Ley 19.628 y Ley 21.719 (protección de datos personales), Ley 19.496 (consumidor)
// y Código del Trabajo (no discriminación). Antes de lanzar conviene una revisión final de un abogado.
// Identificación del responsable: completar razón social, RUT y domicilio cuando estén definidos (se muestran solo si tienen valor).
// RUT indicado por el titular el 11-11-2026 (dígito verificador válido). La razón social y el domicilio están
// pendientes de confirmar con los datos inscritos en el SII antes del lanzamiento.
// Representante legal y delegado de protección de datos: completar cuando estén definidos (se muestran solo si tienen valor).
const OPERADOR = { nombre: 'VINKA', razon: 'VINKA Plataforma Laboral SpA', rut: '77.854.185-8', domicilio: '2 Norte 1150, oficina 402, Talca, Región del Maule', representante: '', delegado: '' }
const CONTACTO = 'contacto@vinka.cl'

const mail = <a href={`mailto:${CONTACTO}`} className="font-semibold text-rosa-texto underline">{CONTACTO}</a>
const quien = [OPERADOR.razon, OPERADOR.rut && `RUT ${OPERADOR.rut}`, OPERADOR.domicilio && `con domicilio en ${OPERADOR.domicilio}`].filter(Boolean).join(', ')

const DOCS = {
  terminos: {
    title: 'Términos y condiciones de uso',
    intro: <>Estos términos regulan el uso de {OPERADOR.nombre}{quien ? ` (${quien})` : ''}, en la app y en el sitio web. Al crear una cuenta o usar la plataforma aceptas estos términos y la <Link to="/legal/privacidad" className="underline">política de privacidad</Link>.</>,
    sections: [
      ['1. Qué es VINKA', [
        'VINKA es una plataforma chilena que conecta a personas que buscan trabajo con empresas que ofrecen vacantes, y entrega a las empresas herramientas para gestionar sus procesos de selección.',
        'VINKA no es empleador, no es agencia de empleo de quienes postulan ni parte del contrato de trabajo que se pueda celebrar. La decisión de contratar y las condiciones laborales son siempre responsabilidad de la empresa y de la persona contratada.',
      ]],
      ['2. Cuentas', [
        'Para usar VINKA debes tener 18 años o más y entregar datos verdaderos. La cuenta es personal: no la compartas ni la cedas, y cuida tu contraseña.',
        'Cada cuenta pertenece a una sola empresa. Las consultoras pueden administrar empresas clientes desde su cuenta matriz.',
        'Puedes eliminar tu cuenta cuando quieras desde «Mi cuenta» (el círculo con tus iniciales).',
      ]],
      ['3. Postulantes', [
        'Usar VINKA para buscar trabajo, postular, hacer match y conversar con empresas es gratis. Ninguna empresa puede cobrarte por postular, ser entrevistado/a o contratado/a; si alguien lo intenta, avísanos.',
        'Un match indica interés mutuo en una vacante. No es una oferta de trabajo ni una promesa de contratación.',
        'Eres responsable de que tu perfil, CV, video y respuestas sean verdaderos.',
      ]],
      ['4. Empresas y consultoras', [
        'Las empresas deben ser verificadas por VINKA antes de publicar. Podemos pedir antecedentes de la empresa y de quien la representa, y rechazar o suspender una verificación.',
        'Está prohibido publicar ofertas falsas, engañosas o que no correspondan a un empleo real; pedir pagos o depósitos a postulantes; solicitar datos que no sean necesarios para el proceso; y excluir o preferir a personas por motivos discriminatorios según el artículo 2° del Código del Trabajo y la Ley 20.609 (raza, sexo, edad, estado civil, religión, opinión política, nacionalidad, discapacidad, orientación sexual, identidad de género, entre otros).',
        'La empresa es responsable de sus vacantes, de las decisiones de selección, de las ofertas que envía y del uso que su equipo dé a los datos de postulantes, que solo puede ser para sus procesos de selección. Los datos de contacto de un postulante solo se usan si él o ella los comparte.',
        'Una consultora que administra empresas clientes declara contar con el mandato de cada cliente. Puede publicar vacantes a nombre del cliente o como «Empresa confidencial»; en ambos casos los postulantes ven que el proceso es gestionado por la consultora.',
        'Las herramientas de inteligencia artificial (resúmenes, sugerencias de texto, revisión de lenguaje) son una ayuda: no deciden por la empresa, y toda decisión de selección debe tomarla una persona.',
      ]],
      ['5. Datos personales de postulantes (encargo de tratamiento)', [
        'Respecto de los datos de sus postulantes (incluidos los que postulan sin cuenta o que la empresa importa desde otros portales), sus notas, evaluaciones, entrevistas, cartas oferta y evaluaciones psicolaborales, la empresa es responsable del tratamiento y VINKA actúa como encargado, según el artículo 15 bis de la Ley 19.628.',
        'Objeto y finalidad: operar las herramientas de selección contratadas. Duración: mientras esté vigente la cuenta de la empresa. Datos: identificación, contacto, antecedentes laborales y académicos, respuestas, evaluaciones y, con autorización expresa de la persona, resultados de tests. Titulares: postulantes, personas evaluadas y sus referencias.',
        'VINKA trata esos datos solo según las instrucciones de la empresa y para esa finalidad: no los cede ni los usa para fines propios, salvo de forma agregada y anónima para mejorar el servicio. Mantiene su reserva y la exige a su personal y asesores.',
        'La empresa autoriza a VINKA a usar como subencargados a los proveedores de la sección 8 de la política de privacidad. VINKA avisará en la app con 30 días de anticipación cualquier cambio en esa lista, y la empresa podrá oponerse.',
        'VINKA aplica las medidas de seguridad descritas en la política de privacidad, avisa a la empresa de cualquier vulneración que afecte sus datos sin dilación indebida (a más tardar 48 horas después de conocerla) y la apoya para responder las solicitudes de las personas, que también pueden llegar a través de VINKA.',
        'La empresa garantiza que tiene una base legal para tratar los datos que carga y, cuando corresponda, el consentimiento expreso de las personas (por ejemplo, para evaluaciones psicolaborales, que se autorizan desde VINKA).',
        'Al cerrar la cuenta, VINKA entrega a la empresa una copia de sus datos si la pide dentro de 30 días y luego los suprime, salvo que la ley obligue a conservarlos.',
        'Quienes integran el equipo de la empresa, y los asesores o colaboradores invitados a una vacante, deben mantener en reserva los datos de postulantes y usarlos solo para ese proceso, también después de terminar su participación.',
      ]],
      ['6. Planes y pagos de empresas', [
        'Los planes, sus límites y precios son los publicados en la app al momento de contratar. Los precios se expresan en pesos chilenos más IVA y se cobran por período mensual.',
        'Las cuentas nuevas pueden partir con un período de prueba. Al terminar, si no se registra el pago, la cuenta pasa al plan gratuito con sus límites; no se borran las vacantes ni los procesos.',
        'En una consultora, el plan de la matriz cubre a todas sus empresas clientes y los límites se cuentan para el grupo completo.',
        'Los destacados de vacantes duran el plazo indicado al activarlos.',
      ]],
      ['7. Asesorías para postulantes', [
        'VINKA ofrece servicios opcionales y pagados de revisión de CV y asesoría de búsqueda, con el contenido, plazo y precio publicados en la app.',
        'Contratar una asesoría no influye en tus postulaciones, matches ni en cómo te ven las empresas, y no garantiza un empleo. Las empresas no saben si contrataste una.',
        'El pago se coordina después de que VINKA confirma el servicio contigo, y puedes cancelar la solicitud antes de pagar. Una vez confirmado el pago, VINKA te escribe en el chat de la asesoría con el plazo y te asigna un asesor o asesora. Toda la asesoría ocurre dentro de VINKA.',
        'Si el servicio no se entrega como fue descrito, escríbenos y lo revisaremos según la Ley 19.496 sobre protección de los derechos de los consumidores.',
      ]],
      ['8. Uso correcto', [
        'No puedes usar VINKA para acosar, amenazar o discriminar; suplantar a otra persona o empresa; enviar spam o publicidad; compartir contenido ilegal u ofensivo; extraer datos de forma masiva; ni intentar vulnerar la seguridad de la plataforma.',
        'Por seguridad, no compartas datos de pago ni pidas dinero dentro de VINKA.',
        'Podemos ocultar contenido, pausar vacantes o suspender cuentas que no cumplan estos términos. Si crees que fue un error, escríbenos.',
      ]],
      ['9. Contenido y propiedad', [
        'Lo que subes (perfil, CV, video, vacantes, logos) sigue siendo tuyo. Nos das permiso para guardarlo y mostrarlo dentro de VINKA solo para operar el servicio y según tu configuración de visibilidad.',
        'La marca, el diseño y el software de VINKA son de sus titulares y no pueden copiarse ni usarse sin autorización.',
      ]],
      ['10. Responsabilidad', [
        'Trabajamos para que VINKA esté disponible y sea segura, pero puede haber interrupciones o errores. VINKA no garantiza que encuentres empleo o candidatos, ni responde por la veracidad de la información que publican usuarios y empresas, sin perjuicio de los derechos que te reconoce la ley.',
        'Si ves una vacante sospechosa o un comportamiento indebido, repórtalo desde la app o a nuestro correo.',
      ]],
      ['11. Cambios y ley aplicable', [
        'Podemos actualizar estos términos. Cada versión tiene un número y una fecha. Si el cambio es importante, te avisaremos en la app antes de que rija y te pediremos aceptarlo; guardamos qué versión aceptaste y cuándo.',
        'Estos términos se rigen por las leyes de Chile.',
      ]],
      ['12. Contacto', [<>Para consultas, reclamos o reportes: {mail}. También puedes escribirnos desde Ayuda en la app.</>]],
    ],
  },
  privacidad: {
    title: 'Política de privacidad',
    intro: <>En {OPERADOR.nombre}{quien ? ` (${quien})` : ''} tratamos tus datos personales según la Ley 19.628 sobre protección de datos personales, modificada por la Ley 21.719. Aquí explicamos qué datos usamos, para qué y con qué base legal, con quién los compartimos, cuánto tiempo los guardamos y cómo ejercer tus derechos. {OPERADOR.nombre} es responsable del tratamiento{OPERADOR.representante ? `; su representante legal es ${OPERADOR.representante}` : ''}{OPERADOR.delegado ? `; su delegado de protección de datos es ${OPERADOR.delegado}` : ''}. Contacto: {mail}.</>,
    sections: [
      ['1. Qué datos recopilamos', [
        'Cuenta: nombre, apellido, correo, teléfono y contraseña (cifrada). También qué versión de estos textos aceptaste y cuándo.',
        'Perfil laboral: cargo buscado, comuna y región, experiencia, estudios, habilidades, disponibilidad, presentación, renta esperada (opcional), video de presentación (opcional), CV si decides guardarlo y respuestas a preguntas de filtro.',
        'Empresas: razón social, RUT, rubro, ubicación, logo, datos de quienes integran el equipo y antecedentes de verificación.',
        'Uso de la app: postulaciones, intereses, matches, mensajes, entrevistas, ofertas, notificaciones, vacantes que viste, estado en línea y reportes que nos envías. También registramos hasta qué mensaje leíste cada conversación, solo para mostrarte los no leídos en tus dispositivos; la otra persona no ve si leíste sus mensajes.',
        'Evaluaciones psicolaborales y test DISC: solo si una empresa te evalúa y tú lo autorizas (sección 6).',
        'Datos técnicos: dispositivo, navegador y registros de errores para mantener la app funcionando y segura.',
        'En tu dispositivo guardamos tu sesión y algunas preferencias (por ejemplo, si ves las vacantes como tarjetas o lista). No usamos cookies de publicidad ni de seguimiento.',
      ]],
      ['2. Para qué los usamos y con qué base legal', [
        'Crear y operar tu cuenta, postulaciones, matches, chat, agenda, entrevistas y ofertas: tu consentimiento al registrarte y la ejecución del servicio que pediste.',
        'Mostrar tu perfil a una empresa cuando postulas, haces match o lo dejas visible: tu consentimiento, que puedes retirar ocultando tu perfil.',
        'Verificar empresas y prevenir fraudes, ofertas falsas y abusos: interés legítimo de VINKA y de quienes usan la plataforma en un entorno seguro.',
        'Avisos dentro de la app, al teléfono o por correo sobre tus procesos: ejecución del servicio; puedes desactivarlos en tu cuenta.',
        'Novedades de VINKA por correo: solo si lo aceptas (casilla opcional).',
        'Prestar las asesorías pagadas que contrates y gestionar los planes de las empresas: ejecución del contrato. Registros de pagos: obligación legal tributaria.',
        'Responder tus consultas y reportes, y mejorar VINKA con estadísticas agregadas y anónimas: interés legítimo.',
        'No vendemos tus datos ni los usamos para publicidad de terceros.',
      ]],
      ['3. Datos que pueden ser sensibles', [
        'La ley protege especialmente algunos datos. Tu video muestra tu rostro y tu voz, y una evaluación psicolaboral o un test DISC describen aspectos personales. Solo los tratamos con tu consentimiento expreso, en una casilla separada, en el momento de entregarlos. Puedes retirarlo cuando quieras.',
        'No pedimos tu RUT de persona, edad, foto, estado civil, religión ni datos de salud. Si los incluyes en tu CV o en tu video, no los usamos para mostrarte a empresas ni para calcular tu calce, y le pedimos lo mismo a las empresas.',
        'Tu renta esperada es opcional y las empresas solo ven un rango aproximado.',
      ]],
      ['4. Qué ven las empresas', [
        'Ven tu nombre con la inicial del apellido, tu perfil laboral y tu presentación, según la visibilidad que elijas. Puedes ocultar tu perfil cuando quieras.',
        'Tu teléfono y correo son privados: una empresa solo los ve si tú decides compartirlos después de un match.',
        'No ven tu renta esperada exacta: solo un rango aproximado (por ejemplo, entre $500.000 y $600.000) y si calza con la renta de la vacante.',
        'Tu video se guarda en almacenamiento privado y, solo si lo autorizaste, se reproduce mediante enlaces temporales para empresas con las que tienes un proceso.',
        'Si una vacante tiene preguntas de filtro, la empresa ve tus respuestas. Su equipo puede dejar notas y evaluaciones internas sobre tu postulación, que se usan solo para ese proceso.',
        'Si la vacante es de una consultora que recluta para un cliente, ven tus datos la consultora y las personas del cliente autorizadas para ese proceso.',
      ]],
      ['5. Inteligencia artificial, puntaje de calce y filtros', [
        'Si subes tu CV, un asistente de inteligencia artificial lo lee solo para proponerte datos laborales (cargos, estudios, habilidades). Solo se guarda en tu perfil lo que tú confirmas.',
        'Puntaje de calce: cuando una empresa lo pide, el asistente compara tu perfil laboral con los requisitos de la vacante y entrega un porcentaje de 0 a 100, un resumen, lo que cumples, lo que no se ve en tu perfil y qué conviene confirmar en la entrevista. Considera solo experiencia, estudios, habilidades, disponibilidad, ubicación y tus respuestas; tiene prohibido considerar o inferir edad, sexo, nacionalidad u otros criterios discriminatorios, y no recibe tu nombre ni tu contacto.',
        'Preguntas eliminatorias: si la vacante tiene una pregunta con un requisito excluyente y tu respuesta no lo cumple, la empresa ve la marca «No cumple filtro». No te descarta automáticamente.',
        'Ni el puntaje ni el filtro deciden: toda decisión de selección la toma una persona. Puedes pedir que te expliquen el resultado y que una persona lo revise, desde «Mi cuenta» → «Hacer una solicitud». Cada uso del asistente queda registrado (quién, cuándo y para qué vacante).',
        'El asistente de ayuda responde consultas sobre la app y puede crear un reporte cuando se lo pides.',
        'El proveedor de inteligencia artificial (Anthropic) procesa estos textos solo para entregarnos la respuesta y no los usa para entrenar sus modelos.',
      ]],
      ['6. Evaluaciones psicolaborales y test DISC', [
        'Una empresa o consultora puede evaluarte con las herramientas de VINKA. En ese caso la empresa es responsable de tus datos y VINKA los trata por su cuenta.',
        'Antes, te enviará un enlace para que autorices la evaluación tú mismo/a (o dejará constancia de cómo obtuvo tu autorización por escrito). Sin autorización no se puede preparar el informe.',
        'Con tus documentos (CV, transcripción de tu entrevista, referencias y resultados de tests), un asistente de IA prepara un borrador de informe que revisa y cierra un profesional. Para esto el asistente recibe tu nombre. El informe lo ve solo la empresa que te evalúa.',
        'El test DISC se responde con un enlace propio y lo aceptas antes de empezar. Describe tu estilo de trabajo, no tu capacidad, y no decide por sí solo.',
        'Puedes retirar tu autorización desde el mismo enlace mientras el informe no esté cerrado. Cada documento se borra 12 meses después de cargarlo; el test DISC, 12 meses después de responderlo (o de enviado, si no se responde); y el informe, 12 meses después de cerrada la evaluación (o a los 24 meses de creada si nunca se cerró). Los archivos se eliminan del almacenamiento al día siguiente.',
      ]],
      ['7. Asesorías', [
        'Si pides una asesoría, autorizas que el equipo de VINKA vea tu perfil laboral y te escriba por el chat de la asesoría para coordinar el servicio y su pago. Las asesorías no usan WhatsApp, llamadas ni correos: todo ocurre dentro de VINKA.',
        'El asesor o asesora asignado ve tu perfil laboral, tu nombre con la inicial del apellido, tu CV guardado y lo que compartas en el chat de la asesoría, pero no tu teléfono ni tu correo. Toda la asesoría ocurre dentro de VINKA, y VINKA puede revisar esas conversaciones para resguardar la calidad y tu seguridad.',
        'Las empresas no ven si contrataste una asesoría.',
        'Los asesores tienen un perfil público (nombre profesional, foto, presentación, experiencia y servicios) que ellos escriben y VINKA aprueba. Solo lo ven personas con cuenta de postulante o de asesor, no las empresas. Su teléfono y correo no se muestran.',
        'Los asesores de VINKA también reclutan para empresas y firman un acuerdo de confidencialidad. Quien gestiona una vacante puede invitar a otro asesor de VINKA a ver el proceso de esa vacante (solo para revisarlo y conversar sobre él, sin mover candidatos): ese asesor ve los mismos datos de los postulantes que ve el equipo de la vacante y debe mantenerlos en reserva.',
      ]],
      ['8. Si no tienes cuenta', [
        'Si postulas desde la página de empleos de una empresa, o la empresa cargó tus datos desde otro portal donde postulaste, esa empresa es responsable de tus datos y VINKA los trata por su cuenta. En tu página «Tu proceso» te indicamos de dónde los obtuvo.',
        'Guardamos solo lo necesario para ese proceso (nombre, correo, teléfono, cargo, mensaje y lo que registre la empresa). Se eliminan 12 meses después de tu última etapa si no creas una cuenta.',
        'Desde el enlace de «Tu proceso» puedes pedir ver, corregir o borrar tus datos, u oponerte a su uso. Avisamos a la empresa y la ayudamos a responderte dentro del plazo legal.',
      ]],
      ['9. Con quién compartimos datos y en qué países', [
        'Con las empresas, consultoras y asesores, en los casos y con los límites explicados arriba.',
        'Con proveedores que nos prestan servicios y solo pueden usar los datos para eso (encargados): base de datos y archivos, Supabase (servidores en São Paulo, Brasil); alojamiento de la app, Vercel (Estados Unidos); envío de correos, Resend (Estados Unidos); inteligencia artificial, Anthropic (Estados Unidos); y notificaciones al teléfono, Apple y Google según tu dispositivo. Si suscribes tu calendario (Google, Apple u otro), ese servicio lee tus entrevistas desde un enlace privado que puedes desactivar.',
        'Brasil y Estados Unidos están fuera de Chile. Cada proveedor está obligado por contrato a usar los datos solo para prestarnos el servicio y a protegerlos con medidas de seguridad adecuadas. Cuando la Agencia de Protección de Datos Personales publique la lista de países con nivel adecuado y las cláusulas modelo, ajustaremos estos acuerdos e informaremos aquí.',
        'Con autoridades, solo cuando la ley lo exija.',
      ]],
      ['10. Cuánto tiempo los guardamos', [
        'Cuenta, perfil, video, CV, intereses, matches y mensajes: mientras tengas tu cuenta. Al eliminarla los borramos.',
        'Notas y evaluaciones de las empresas: 12 meses después de cerrado el proceso o la vacante, o 24 meses sin movimiento si el proceso nunca se cerró. Puntajes y resúmenes de IA: 12 meses desde que se generan.',
        'Postulantes sin cuenta y sus correos: 12 meses. Etiquetas que pone una empresa, vacantes vistas y registro de uso de IA: 24 meses. Historial de etapas y registros de auditoría: 36 meses. Registros de errores: 90 días.',
        'Evaluaciones psicolaborales y DISC: los plazos de la sección 6.',
        'Solicitudes sobre tus datos, su respuesta y la constancia de cómo te la comunicamos: 36 meses después de respondidas, para acreditar que cumplimos.',
        'Podemos conservar por más tiempo lo que la ley nos obligue a guardar (por ejemplo, registros de pagos), solo para ese fin.',
      ]],
      ['11. Seguridad', [
        'Usamos conexiones cifradas, contraseñas cifradas, almacenamiento privado para archivos y videos, enlaces temporales, permisos por rol dentro de cada empresa y control de acceso en cada tabla de la base de datos. Revisamos estas medidas con pruebas automáticas en cada cambio.',
        'Ningún sistema es infalible. Si ocurre un incidente que ponga en riesgo tus datos, lo informaremos a la Agencia de Protección de Datos Personales sin dilaciones y te avisaremos directamente cuando la ley lo exija.',
      ]],
      ['12. Tus derechos', [
        'Tienes derecho a acceder a tus datos, rectificarlos, pedir su supresión, oponerte a ciertos tratamientos, solicitar su portabilidad, pedir el bloqueo temporal mientras se resuelve una solicitud y no ser objeto de decisiones basadas solo en un tratamiento automatizado. También puedes retirar tu consentimiento cuando quieras, sin efecto retroactivo.',
        'Desde «Mi cuenta» puedes editar tus datos, descargar una copia (incluye los puntajes de IA sobre ti y su lógica), ocultar tu perfil, eliminar tu cuenta o hacer una solicitud y seguir su plazo. Si no tienes cuenta, usa el enlace de «Tu proceso».',
        <>Respondemos dentro de 30 días corridos (prorrogables una vez por otros 30, avisándote) y resolvemos el bloqueo temporal en 2 días hábiles. Es gratis. También puedes escribir a {mail} desde el correo de tu cuenta. Si no quedas conforme con la respuesta, puedes reclamar ante la Agencia de Protección de Datos Personales.</>,
      ]],
      ['13. Menores de edad', ['VINKA es solo para mayores de 18 años. Si detectamos una cuenta de un menor, la eliminaremos.']],
      ['14. Cambios', ['Cada versión de esta política tiene un número y una fecha. Si el cambio es importante, te avisaremos en la app antes de que rija y te pediremos aceptarlo; guardamos qué versión aceptaste y cuándo.']],
      ['15. Contacto', [<>Para consultas o solicitudes sobre tus datos personales: {mail}, o desde «Mi cuenta» → «Hacer una solicitud».</>]],
    ],
  },
}

export default function Legal() {
  const { doc } = useParams()
  const d = DOCS[doc] || DOCS.terminos
  return (
    <Screen>
      <TopBar back title={d.title} />
      <article className="flex flex-col gap-5 px-6 pb-12 text-[15px] leading-relaxed text-tinta-2 lg:max-w-3xl">
        <p className="text-[13px] text-tinta-suave">Versión {LEGAL_VERSION} · vigente desde el {LEGAL_DATE}</p>
        <p>{d.intro}</p>
        {d.sections.map(([h, ps]) => (
          <section key={h} className="flex flex-col gap-2">
            <h2 className="text-[17px] font-bold text-tinta">{h}</h2>
            {ps.map((p, i) => <p key={i}>{p}</p>)}
          </section>
        ))}
        <p className="text-[13px] text-tinta-suave">Ver también: {doc === 'privacidad' ? <Link to="/legal/terminos" className="underline">Términos y condiciones de uso</Link> : <Link to="/legal/privacidad" className="underline">Política de privacidad</Link>}</p>
      </article>
    </Screen>
  )
}
