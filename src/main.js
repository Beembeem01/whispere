const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

document.addEventListener("DOMContentLoaded", async () => {
  const providerLocal = document.getElementById("provider-local");
  const providerRemote = document.getElementById("provider-remote");
  const localSettings = document.getElementById("local-settings");
  const remoteSettings = document.getElementById("remote-settings");
  const recordHotkeyBtn = document.getElementById("record-hotkey-btn");
  const hotkeyInput = document.getElementById("hotkey-input");
  const statusText = document.getElementById("status-text");
  const statusIndicator = document.querySelector(".status-indicator");
  
  const apiKeyInput = document.getElementById("api-key");
  const apiEndpointInput = document.getElementById("api-endpoint");
  const localEndpointInput = document.getElementById("local-endpoint");
  const localModelSelect = document.getElementById("local-model-select");
  const refreshModelsBtn = document.getElementById("refresh-models-btn");

  // Load saved settings if any (simplified for this demo)
  apiKeyInput.value = localStorage.getItem("whispere_api_key") || localStorage.getItem("wispr_api_key") || "";
  apiEndpointInput.value = localStorage.getItem("whispere_endpoint") || localStorage.getItem("wispr_endpoint") || "https://api.openai.com/v1/audio/transcriptions";
  localEndpointInput.value = localStorage.getItem("whispere_local_endpoint") || localStorage.getItem("wispr_local_endpoint") || "http://localhost:8080/v1/audio/transcriptions";
  
  apiKeyInput.addEventListener("change", (e) => localStorage.setItem("whispere_api_key", e.target.value));
  apiEndpointInput.addEventListener("change", (e) => localStorage.setItem("whispere_endpoint", e.target.value));
  localEndpointInput.addEventListener("change", (e) => {
    localStorage.setItem("whispere_local_endpoint", e.target.value);
    loadLocalModels();
  });

  let savedLocalModel = localStorage.getItem("whispere_local_model") || localStorage.getItem("wispr_local_model") || "";
  localModelSelect.addEventListener("change", (e) => {
    localStorage.setItem("whispere_local_model", e.target.value);
    savedLocalModel = e.target.value;
  });

  function getBaseUrl(endpoint) {
    try {
      const url = new URL(endpoint);
      return url.origin;
    } catch (e) {
      return endpoint.split('/v1/')[0] || 'http://localhost:8080';
    }
  }

  async function loadLocalModels() {
    localModelSelect.innerHTML = '<option value="">Loading models...</option>';
    const endpoint = localEndpointInput.value;
    const baseUrl = getBaseUrl(endpoint);
    const endpointsToTry = [
      `${baseUrl}/api/models`,
      `${baseUrl}/v1/models`,
      `${baseUrl}/api/tags`
    ];
    
    let models = [];
    let lastError;

    for (const url of endpointsToTry) {
      try {
        console.log(`Attempting to fetch models from: ${url}`);
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          console.log(`Successfully fetched models from ${url}:`, data);
          
          if (Array.isArray(data)) {
            models = data.map(item => {
              const name = typeof item === 'string' ? item : (item.name || item.id || item.model);
              return { id: name, label: name };
            });
          } else if (data.models && Array.isArray(data.models)) {
            models = data.models.map(item => {
              const name = typeof item === 'string' ? item : (item.name || item.id || item.model);
              return { id: name, label: name };
            });
          } else if (data.data && Array.isArray(data.data)) {
            models = data.data.map(item => {
              const name = item.id || item.name;
              return { id: name, label: name };
            });
          } else if (data.tags && Array.isArray(data.tags)) {
            models = data.tags.map(item => {
              const name = item.name;
              return { id: name, label: name };
            });
          } else if (typeof data === 'object' && data !== null) {
            // It's a dictionary of model name -> model info (e.g. MLX community server)
            const entries = Object.entries(data);
            const hasLoadedInfo = entries.some(([_, val]) => val && typeof val === 'object' && 'loaded' in val);
            
            let filtered = entries;
            if (hasLoadedInfo) {
              filtered = entries.filter(([_, val]) => val && typeof val === 'object' && val.loaded === true);
            }
            
            models = filtered.map(([key, val]) => {
              return { id: key, label: key };
            });
          }
          
          if (models.length > 0) {
            break;
          }
        }
      } catch (e) {
        console.warn(`Failed to fetch from ${url}:`, e);
        lastError = e;
      }
    }

    localModelSelect.innerHTML = '';
    if (models.length > 0) {
      models.forEach(model => {
        const option = document.createElement("option");
        option.value = model.id;
        option.textContent = model.label;
        if (model.id === savedLocalModel) {
          option.selected = true;
        }
        localModelSelect.appendChild(option);
      });
      if (!localModelSelect.value && models.length > 0) {
        localModelSelect.selectedIndex = 0;
        localStorage.setItem("whispere_local_model", localModelSelect.value);
        savedLocalModel = localModelSelect.value;
      }
    } else {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No models found (Check server)";
      localModelSelect.appendChild(option);
      console.error("No models found or error fetching models:", lastError);
    }
  }

  refreshModelsBtn.addEventListener("click", loadLocalModels);
  
  // Call loadLocalModels on startup
  loadLocalModels();

  let currentShortcut = localStorage.getItem("whispere_hotkey") || localStorage.getItem("wispr_hotkey") || "Alt+R";
  hotkeyInput.value = currentShortcut;

  async function registerHotkey(shortcutStr) {
    console.log(`Attempting to register shortcut: ${shortcutStr}`);
    try {
      await invoke('unregister_hotkey', { shortcut: currentShortcut });
      console.log(`Unregistered old shortcut: ${currentShortcut}`);
    } catch (e) {
      console.warn("Unregister failed (likely not registered yet):", e);
    }
    
    try {
      await invoke('register_hotkey', { shortcut: shortcutStr });
      currentShortcut = shortcutStr;
      localStorage.setItem("whispere_hotkey", shortcutStr);
      hotkeyInput.value = shortcutStr;
      console.log(`Successfully registered new shortcut: ${shortcutStr}`);
    } catch (e) {
      console.error(`Failed to register shortcut ${shortcutStr}:`, e);
      alert("Failed to register shortcut: " + e);
      hotkeyInput.value = currentShortcut;
    }
  }

  // Register the saved shortcut on startup
  registerHotkey(currentShortcut);

  let isRecordingShortcut = false;
  recordHotkeyBtn.addEventListener("click", () => {
    isRecordingShortcut = true;
    hotkeyInput.value = "Listening...";
    recordHotkeyBtn.textContent = "Press keys";
    recordHotkeyBtn.disabled = true;
  });

  document.addEventListener("keydown", async (e) => {
    if (!isRecordingShortcut) return;
    e.preventDefault();
    
    // Ignore standalone modifiers
    if (["Alt", "Control", "Shift", "Meta"].includes(e.key)) return;

    let keys = [];
    if (e.metaKey) keys.push("Super");
    if (e.ctrlKey) keys.push("Control");
    if (e.altKey) keys.push("Alt");
    if (e.shiftKey) keys.push("Shift");
    
    let mainKey = e.code;
    if (mainKey.startsWith("Key")) {
      mainKey = mainKey.replace("Key", "");
    } else if (mainKey.startsWith("Digit")) {
      mainKey = mainKey.replace("Digit", "");
    } else if (mainKey === "Space") {
      mainKey = "Space";
    }
    
    keys.push(mainKey);
    let newShortcut = keys.join("+");
    
    isRecordingShortcut = false;
    recordHotkeyBtn.textContent = "Record";
    recordHotkeyBtn.disabled = false;
    
    await registerHotkey(newShortcut);
  });

  function updateProviderView() {
    if (providerLocal.checked) {
      localSettings.classList.remove("hidden");
      remoteSettings.classList.add("hidden");
      loadLocalModels();
    } else {
      localSettings.classList.add("hidden");
      remoteSettings.classList.remove("hidden");
    }
  }

  providerLocal.addEventListener("change", updateProviderView);
  providerRemote.addEventListener("change", updateProviderView);

  // Audio Recording Setup
  let mediaRecorder;
  let audioChunks = [];
  
  console.log("Requesting microphone access...");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    console.log("Microphone initialized successfully. MediaRecorder state:", mediaRecorder.state);
    
    mediaRecorder.ondataavailable = (event) => {
      audioChunks.push(event.data);
    };

    mediaRecorder.onstop = async () => {
      const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      audioChunks = [];
      statusText.textContent = "Transcribing...";
      console.log("Recording stopped. Starting transcription...");
      
      try {
        const text = await transcribeAudio(audioBlob);
        if (text) {
          statusText.textContent = "Pasting...";
          await invoke('paste_text', { text });
          statusText.textContent = "Ready to record";
          console.log("Transcription pasted successfully.");
        } else {
          statusText.textContent = "No text transcribed";
          console.log("Transcription returned empty text.");
        }
      } catch (err) {
        statusText.textContent = "Error: " + err.message;
        console.error("Transcription failed:", err);
      }
    };
  } catch (err) {
    statusText.textContent = "Microphone access denied!";
    console.error("Microphone access initialization failed:", err);
  }

  // Listen to Global Hotkey from Rust
  console.log("Registering hotkey event listeners...");
  await listen('hotkey-down', (event) => {
    console.log("Received 'hotkey-down' event from backend.");
    if (mediaRecorder) {
      if (mediaRecorder.state === "inactive") {
        mediaRecorder.start();
        statusIndicator.classList.add("recording");
        statusText.textContent = "Recording...";
        console.log("MediaRecorder started recording.");
      } else {
        console.warn("Cannot start recording. MediaRecorder state is:", mediaRecorder.state);
      }
    } else {
      console.error("Cannot start recording. mediaRecorder is not initialized.");
      statusText.textContent = "Error: Mic not initialized";
    }
  });

  await listen('hotkey-up', (event) => {
    console.log("Received 'hotkey-up' event from backend.");
    if (mediaRecorder) {
      if (mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        statusIndicator.classList.remove("recording");
        console.log("MediaRecorder stopped recording.");
      } else {
        console.warn("Cannot stop recording. MediaRecorder state is:", mediaRecorder.state);
      }
    } else {
      console.error("Cannot stop recording. mediaRecorder is not initialized.");
    }
  });

  // Transcription Logic
  async function transcribeAudio(audioBlob) {
    const isRemote = providerRemote.checked;
    
    // For local, we could use a local API endpoint (e.g. whisper.cpp running on port 8080)
    // Or we could have invoked Rust to do it natively.
    // To keep it simple, we use a uniform API call structure.
    
    let endpoint = isRemote ? apiEndpointInput.value : localEndpointInput.value;
    let apiKey = isRemote ? apiKeyInput.value : "";
    
    const formData = new FormData();
    // OpenAI API requires a file name with a known audio extension
    formData.append("file", audioBlob, "audio.webm");
    
    let modelToSend = "whisper-1";
    if (!isRemote) {
      const selectedModel = localModelSelect.value;
      if (selectedModel) {
        modelToSend = selectedModel;
      }
    }
    formData.append("model", modelToSend);
    console.log(`Sending transcription request to: ${endpoint} (Model: ${modelToSend})`);
    
    const headers = {};
    if (isRemote && apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers: headers,
      body: formData
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`API Error: ${response.status} ${err}`);
    }

    const data = await response.json();
    return data.text;
  }
});
