import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_API_KEY,
  authDomain: import.meta.env.VITE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_APP_ID,
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
// Cache persistente (IndexedDB): leituras funcionam sem sinal e escritas
// feitas offline (ex.: mapeamento de equipamentos em subsolo) ficam salvas
// no aparelho e são enviadas sozinhas quando a conexão volta — mesmo se a
// página for recarregada. Se o navegador não suportar, cai no padrão.
function criarFirestore() {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch (e) {
    console.warn("Cache offline do Firestore indisponível:", e);
    return getFirestore(app);
  }
}

export const db = criarFirestore();
export const storage = getStorage(app);
