// LifeLink Frontend - comunicação com o backend local.
// LifeLink Frontend - comunicação com o backend online.
const API_BASE_URL = 'https://lifelink-api-aec0.onrender.com';

const authView = document.getElementById('authView');
const dashboardView = document.getElementById('dashboardView');
const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const formTitle = document.getElementById('formTitle');
const formDescription = document.getElementById('formDescription');
const feedback = document.getElementById('feedback');
const welcomeName = document.getElementById('welcomeName');
const profileDetails = document.getElementById('profileDetails');

function showFeedback(message, type = 'error') {
  feedback.textContent = message;
  feedback.className = `feedback ${type}`;
  feedback.hidden = false;
}
function clearFeedback() {
  feedback.hidden = true;
  feedback.textContent = '';
  feedback.className = 'feedback';
}
function setAuthMode(mode) {
  const isLogin = mode === 'login';
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  loginTab.classList.toggle('active', isLogin);
  registerTab.classList.toggle('active', !isLogin);
  loginTab.setAttribute('aria-selected', String(isLogin));
  registerTab.setAttribute('aria-selected', String(!isLogin));
  formTitle.textContent = isLogin ? 'Acesse sua conta' : 'Crie sua conta';
  formDescription.textContent = isLogin
    ? 'Entre para acessar os recursos da plataforma.'
    : 'Preencha seus dados para começar a usar o LifeLink.';
  clearFeedback();
}
loginTab.addEventListener('click', () => setAuthMode('login'));
registerTab.addEventListener('click', () => setAuthMode('register'));

async function readResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.erro || data.mensagem || `Erro na requisição (${response.status}).`);
  }
  return data;
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFeedback();
  const button = loginForm.querySelector('button[type="submit"]');
  const originalText = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Entrando...';

  try {
    const formData = new FormData(loginForm);
    const data = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: String(formData.get('login')).trim(),
        password: String(formData.get('password'))
      })
    }).then(readResponse);

    if (!data.token) throw new Error('O servidor não retornou um token de autenticação.');
    // Para um protótipo local. Em produção, o armazenamento do token deve ser revisto.
    localStorage.setItem('lifelink_token', data.token);
    loginForm.reset();
    await showDashboard(data.usuario);
  } catch (error) {
    showFeedback(`${error.message} Verifique se o backend está rodando em http://localhost:3000.`);
  } finally {
    button.disabled = false;
    button.innerHTML = originalText;
  }
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFeedback();
  const button = registerForm.querySelector('button[type="submit"]');
  const originalText = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Criando conta...';

  try {
    const formData = new FormData(registerForm);
    const data = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: String(formData.get('name')).trim(),
        email: String(formData.get('email')).trim(),
        username: String(formData.get('username')).trim(),
        phone: String(formData.get('phone')).trim(),
        password: String(formData.get('password'))
      })
    }).then(readResponse);

    registerForm.reset();
    setAuthMode('login');
    document.getElementById('login').value = data.usuario?.email || '';
    showFeedback('Cadastro realizado! Agora entre com seu e-mail ou usuário e sua senha.', 'success');
  } catch (error) {
    showFeedback(`${error.message} Verifique se o backend está rodando em http://localhost:3000.`);
  } finally {
    button.disabled = false;
    button.innerHTML = originalText;
  }
});

async function showDashboard(userFromLogin = null) {
  authView.hidden = true;
  dashboardView.hidden = false;
  welcomeName.textContent = userFromLogin?.name?.split(' ')[0] || 'cidadão';

  await Promise.all([
    loadProfile(),
    loadContacts(),
    loadMedicalProfile(),
    loadEmergencies()
  ]);
}

async function loadProfile() {
  const token = localStorage.getItem('lifelink_token');
  if (!token) {
    showLogin();
    return;
  }
  profileDetails.innerHTML = '<p>Carregando dados do perfil...</p>';
  try {
    const data = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(readResponse);

    const user = data.usuario;
    welcomeName.textContent = user.name?.split(' ')[0] || 'cidadão';
    const fields = [
      ['Nome', user.name],
      ['E-mail', user.email],
      ['Usuário', user.username],
      ['Telefone', user.phone || 'Não informado'],
      ['Perfil', user.role],
      ['Situação', user.status]
    ];
    profileDetails.replaceChildren();
    for (const [label, value] of fields) {
      const item = document.createElement('div');
      item.className = 'profile-item';
      const small = document.createElement('small');
      small.textContent = label;
      const strong = document.createElement('strong');
      strong.textContent = value ?? '—';
      item.append(small, strong);
      profileDetails.append(item);
    }
  } catch (error) {
    profileDetails.innerHTML = '';
    const message = document.createElement('p');
    message.textContent = `${error.message} Entre novamente para continuar.`;
    profileDetails.append(message);
    if (/token|autentica|expirado/i.test(error.message)) showLogin();
  }
}

function showLogin() {
  localStorage.removeItem('lifelink_token');
  dashboardView.hidden = true;
  authView.hidden = false;
  setAuthMode('login');
}

document.getElementById('logoutButton').addEventListener('click', showLogin);
document.getElementById('refreshProfile').addEventListener('click', loadProfile);

// MAPA E SOLICITACAO DE EMERGENCIA
let emergencyMap = null;
let emergencyMarker = null;

function showSosFeedback(message, type = 'info') {
  const box = document.getElementById('sosFeedback');
  box.textContent = message;
  box.className = `sos-feedback ${type}`;
  box.hidden = false;
}

function updateEmergencyMap(latitude, longitude) {
  const status = document.getElementById('locationStatus');
  if (typeof L === 'undefined') {
    status.textContent = 'MAPA INDISPONIVEL';
    return;
  }

  if (!emergencyMap) {
    emergencyMap = L.map('emergencyMap').setView([latitude, longitude], 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(emergencyMap);
  } else {
    emergencyMap.setView([latitude, longitude], 15);
  }

  if (emergencyMarker) emergencyMarker.remove();
  emergencyMarker = L.marker([latitude, longitude])
    .addTo(emergencyMap)
    .bindPopup('Localização registrada')
    .openPopup();

  status.textContent = 'LOCALIZACAO OBTIDA';
  setTimeout(() => emergencyMap && emergencyMap.invalidateSize(), 150);
}

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Este navegador não oferece suporte à localização GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => resolve(position.coords),
      error => {
        const messages = {
          1: 'Permita o acesso à localização nas configurações do navegador.',
          2: 'Não foi possível determinar sua localização. Verifique o GPS ou a conexão.',
          3: 'A localização demorou demais. Tente novamente.'
        };
        reject(new Error(messages[error.code] || 'Falha ao obter localização.'));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

async function requestEmergency() {
  const token = localStorage.getItem('lifelink_token');
  if (!token) {
    showLogin();
    return;
  }

  const confirmed = confirm(
    'Deseja registrar uma solicitação de emergência no LifeLink? ' +
    'Esta ação será gravada no banco de dados do projeto.'
  );
  if (!confirmed) return;

  const button = document.getElementById('sosButton');
  button.disabled = true;
  showSosFeedback('Obtendo sua localização GPS...', 'info');

  try {
    const coords = await getCurrentPosition();
    updateEmergencyMap(coords.latitude, coords.longitude);

    const body = {
      emergency_type: document.getElementById('emergencyType').value,
      priority: 'HIGH',
      description: document.getElementById('emergencyDescription').value.trim(),
      latitude: coords.latitude,
      longitude: coords.longitude,
      address: 'Localização obtida por GPS'
    };

    const data = await fetch(`${API_BASE_URL}/api/emergencies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(body)
    }).then(readResponse);

    const emergency = data.emergencia;
    showSosFeedback(
      `Solicitação registrada! Protocolo: ${emergency.protocol}. ` +
      'Este é um registro do protótipo acadêmico; nenhum serviço público foi acionado.',
      'success'
    );

    document.getElementById('emergencyDescription').value = '';
    await loadEmergencies();
  } catch (error) {
    showSosFeedback(error.message, 'error');
    if (/token|autentica|expirado/i.test(error.message)) showLogin();
  } finally {
    button.disabled = false;
  }
}

document.getElementById('sosButton').addEventListener('click', requestEmergency);

function formatDate(value) {
  if (!value) return 'Data não informada';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('pt-BR');
}

const statusLabels = {
  CREATED: 'Registrada',
  WAITING_TEAM: 'Aguardando equipe',
  TEAM_ASSIGNED: 'Equipe designada',
  IN_TRANSIT: 'Equipe em deslocamento',
  ARRIVED: 'Equipe chegou',
  IN_SERVICE: 'Em atendimento',
  FINISHED: 'Finalizada',
  CANCELLED: 'Cancelada'
};

async function loadEmergencies() {
  const token = localStorage.getItem('lifelink_token');
  const list = document.getElementById('emergenciesList');
  if (!token) return;

  list.innerHTML = '<p>Carregando solicitações...</p>';
  try {
    const data = await fetch(`${API_BASE_URL}/api/emergencies`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(readResponse);

    const emergencies = data.emergencias || [];
    list.replaceChildren();

    if (!emergencies.length) {
      list.innerHTML = '<p>Você ainda não possui solicitações registradas.</p>';
      return;
    }

    emergencies.forEach(emergency => {
      const card = document.createElement('article');
      card.className = 'emergency-item';

      const heading = document.createElement('div');
      heading.className = 'emergency-item-heading';

      const protocol = document.createElement('strong');
      protocol.textContent = emergency.protocol || `Emergência #${emergency.id}`;

      const status = document.createElement('span');
      status.className = 'emergency-status';
      status.textContent = statusLabels[emergency.status] || emergency.status;

      const details = document.createElement('p');
      details.textContent =
        `${emergency.emergency_type} • ${emergency.priority} • ${formatDate(emergency.created_at)}`;

      const viewButton = document.createElement('button');
      viewButton.type = 'button';
      viewButton.className = 'text-button';
      viewButton.textContent = 'Ver histórico';
      viewButton.addEventListener('click', () => loadEmergencyEvents(emergency.id, card));

      heading.append(protocol, status);
      card.append(heading, details, viewButton);
      list.append(card);
    });
  } catch (error) {
    list.replaceChildren();
    const message = document.createElement('p');
    message.textContent = error.message;
    list.append(message);
    if (/token|autentica|expirado/i.test(error.message)) showLogin();
  }
}

async function loadEmergencyEvents(id, card) {
  const token = localStorage.getItem('lifelink_token');
  const existing = card.querySelector('.event-history');
  if (existing) {
    existing.remove();
    return;
  }

  try {
    const data = await fetch(`${API_BASE_URL}/api/emergencies/${id}/events`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(readResponse);

    const history = document.createElement('div');
    history.className = 'event-history';

    if (!data.historico || !data.historico.length) {
      history.textContent = 'Nenhum evento registrado.';
    } else {
      data.historico.forEach(event => {
        const row = document.createElement('div');
        row.className = 'event-row';
        const title = document.createElement('strong');
        title.textContent = statusLabels[event.new_status] || event.event_type;
        const description = document.createElement('p');
        description.textContent = event.description || 'Atualização da ocorrência.';
        const date = document.createElement('small');
        date.textContent = formatDate(event.created_at);
        row.append(title, description, date);
        history.append(row);
      });
    }
    card.append(history);
  } catch (error) {
    showSosFeedback(error.message, 'error');
  }
}

document.getElementById('refreshEmergencies').addEventListener('click', loadEmergencies);

// ==========================================
// CONTATOS DE EMERGENCIA - LIFELINK
// ==========================================

const contactForm = document.getElementById('contactForm');
const contactsList = document.getElementById('contactsList');
const contactsFeedback = document.getElementById('contactsFeedback');
const contactId = document.getElementById('contactId');
const saveContactButton = document.getElementById('saveContactButton');

function showContactsFeedback(message, type = 'error') {
  contactsFeedback.textContent = message;
  contactsFeedback.className = `feedback ${type}`;
  contactsFeedback.hidden = false;
}

function clearContactForm() {
  contactForm.reset();
  contactId.value = '';
  saveContactButton.innerHTML = 'Salvar contato <span>→</span>';
  document.getElementById('cancelContactEdit').hidden = true;
}

async function loadContacts() {
  const token = localStorage.getItem('lifelink_token');

  if (!token) {
    showLogin();
    return;
  }

  contactsList.innerHTML = '<p>Carregando contatos...</p>';

  try {
    const data = await fetch(
      `${API_BASE_URL}/api/auth/emergency-contacts`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    ).then(readResponse);

    contactsList.replaceChildren();

    if (!data.contatos || data.contatos.length === 0) {
      contactsList.innerHTML = '<p>Nenhum contato cadastrado.</p>';
      return;
    }

    data.contatos.forEach(contact => {
      const item = document.createElement('div');
      item.className = 'profile-item';

      const name = document.createElement('strong');
      name.textContent = contact.name;

      const phone = document.createElement('p');
      phone.textContent = `Telefone: ${contact.phone}`;

      const relationship = document.createElement('small');
      relationship.textContent =
        `Relação: ${contact.relationship || 'Não informada'}`;

      const actions = document.createElement('div');
      actions.className = 'contact-actions';

      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'text-button';
      editButton.textContent = 'Editar';

      editButton.addEventListener('click', () => {
        contactId.value = contact.id;
        document.getElementById('contactName').value = contact.name;
        document.getElementById('contactPhone').value = contact.phone;
        document.getElementById('contactRelationship').value =
          contact.relationship || '';

        saveContactButton.innerHTML = 'Atualizar contato <span>→</span>';
        document.getElementById('cancelContactEdit').hidden = false;

        contactForm.scrollIntoView({
          behavior: 'smooth',
          block: 'center'
        });
      });

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'text-button';
      deleteButton.textContent = 'Excluir';

      deleteButton.addEventListener('click', async () => {
        const confirmed = confirm(
          `Deseja realmente excluir o contato ${contact.name}?`
        );

        if (!confirmed) return;

        try {
          await fetch(
            `${API_BASE_URL}/api/auth/emergency-contacts/${contact.id}`,
            {
              method: 'DELETE',
              headers: {
                Authorization: `Bearer ${token}`
              }
            }
          ).then(readResponse);

          showContactsFeedback(
            'Contato excluído com sucesso.',
            'success'
          );

          await loadContacts();
        } catch (error) {
          showContactsFeedback(error.message);
        }
      });

      actions.append(editButton, deleteButton);
      item.append(name, phone, relationship, actions);
      contactsList.append(item);
    });

  } catch (error) {
    contactsList.innerHTML = '';
    const message = document.createElement('p');
    message.textContent = error.message;
    contactsList.append(message);

    if (/token|autentica|expirado/i.test(error.message)) {
      showLogin();
    }
  }
}

contactForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const token = localStorage.getItem('lifelink_token');

  if (!token) {
    showLogin();
    return;
  }

  const id = contactId.value;

  const body = {
    name: document.getElementById('contactName').value.trim(),
    phone: document.getElementById('contactPhone').value.trim(),
    relationship: document.getElementById('contactRelationship').value.trim()
  };

  if (!body.name || !body.phone) {
    showContactsFeedback('Nome e telefone são obrigatórios.');
    return;
  }

  saveContactButton.disabled = true;

  try {
    await fetch(
      id
        ? `${API_BASE_URL}/api/auth/emergency-contacts/${id}`
        : `${API_BASE_URL}/api/auth/emergency-contacts`,
      {
        method: id ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      }
    ).then(readResponse);

    showContactsFeedback(
      id
        ? 'Contato atualizado com sucesso!'
        : 'Contato cadastrado com sucesso!',
      'success'
    );

    clearContactForm();
    await loadContacts();

  } catch (error) {
    showContactsFeedback(error.message);

    if (/token|autentica|expirado/i.test(error.message)) {
      showLogin();
    }
  } finally {
    saveContactButton.disabled = false;
  }
});

document.getElementById('refreshContacts')
  .addEventListener('click', loadContacts);

document.getElementById('cancelContactEdit')
  .addEventListener('click', clearContactForm);

// ==========================================
// PERFIL MÉDICO - LIFELINK
// ==========================================

const medicalProfileForm = document.getElementById('medicalProfileForm');
const medicalFeedback = document.getElementById('medicalFeedback');

function showMedicalFeedback(message, type = 'error') {
  medicalFeedback.textContent = message;
  medicalFeedback.className = `feedback ${type}`;
  medicalFeedback.hidden = false;
}

async function loadMedicalProfile() {
  const token = localStorage.getItem('lifelink_token');

  if (!token) {
    showLogin();
    return;
  }

  try {
    const data = await fetch(
      `${API_BASE_URL}/api/auth/medical-profile`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    ).then(readResponse);

    const profile = data.perfil || data.perfilMedico || data;

    document.getElementById('bloodType').value =
      profile.blood_type || '';

    document.getElementById('allergies').value =
      profile.allergies || '';

    document.getElementById('medications').value =
      profile.medications || '';

    document.getElementById('medicalConditions').value =
      profile.medical_conditions || '';

    document.getElementById('medicalObservations').value =
      profile.observations || '';

  } catch (error) {
    showMedicalFeedback(error.message);

    if (/token|autentica|expirado/i.test(error.message)) {
      showLogin();
    }
  }
}

medicalProfileForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const token = localStorage.getItem('lifelink_token');

  if (!token) {
    showLogin();
    return;
  }

  const button = document.getElementById('saveMedicalProfile');

  const body = {
    blood_type: document.getElementById('bloodType').value,
    allergies: document.getElementById('allergies').value.trim(),
    medications: document.getElementById('medications').value.trim(),
    medical_conditions: document.getElementById('medicalConditions').value.trim(),
    observations: document.getElementById('medicalObservations').value.trim()
  };

  button.disabled = true;

  try {
    await fetch(
      `${API_BASE_URL}/api/auth/medical-profile`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      }
    ).then(readResponse);

    showMedicalFeedback(
      'Perfil médico salvo com sucesso!',
      'success'
    );

    await loadMedicalProfile();

  } catch (error) {
    showMedicalFeedback(error.message);

    if (/token|autentica|expirado/i.test(error.message)) {
      showLogin();
    }
  } finally {
    button.disabled = false;
  }
});

document.getElementById('refreshMedicalProfile')
  .addEventListener('click', loadMedicalProfile);

(async function initialize() {
  const token = localStorage.getItem('lifelink_token');

  if (token) {
    authView.hidden = true;
    dashboardView.hidden = false;

    await Promise.all([
      loadProfile(),
      loadContacts(),
      loadMedicalProfile(),
      loadEmergencies()
    ]);
  } else {
    setAuthMode('login');
  }
})();
