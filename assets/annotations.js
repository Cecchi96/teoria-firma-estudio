/*
 * annotations.js — almacenamiento local de subrayados y comentarios.
 *
 * Usa IndexedDB cuando está disponible y cae a localStorage o memoria.
 * Cada anotación pertenece a una página (unidad/subunidad/pestaña).
 */
(() => {
  "use strict";

  const DB_NAME = "teoria-firma-estudio";
  const DB_VERSION = 1;
  const STORE_NAME = "annotations";
  const LS_KEY = "tf-annotations-v1";

  let dbPromise = null;
  let mode = "indexeddb";
  const memory = new Map();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("indexeddb-unavailable"));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("pageKey", "pageKey", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("indexeddb-open-failed"));
    });
    return dbPromise;
  }

  function readLocal() {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || "[]");
    } catch (error) {
      return [];
    }
  }

  function writeLocal(items) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(items));
      return true;
    } catch (error) {
      return false;
    }
  }

  async function getAllLocal(pageKey) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const index = tx.objectStore(STORE_NAME).index("pageKey");
        const request = index.getAll(pageKey);
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    } catch (error) {
      const local = readLocal().filter((item) => item.pageKey === pageKey);
      if (local.length) {
        mode = "localstorage";
        return local;
      }
      mode = "memory";
      return [...memory.values()].filter((item) => item.pageKey === pageKey);
    }
  }

  async function putLocal(annotation) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(annotation);
        tx.oncomplete = () => resolve(annotation);
        tx.onerror = () => reject(tx.error);
      });
    } catch (error) {
      const local = readLocal();
      const index = local.findIndex((item) => item.id === annotation.id);
      if (index >= 0) local[index] = annotation;
      else local.push(annotation);
      if (writeLocal(local)) mode = "localstorage";
      else {
        mode = "memory";
        memory.set(annotation.id, annotation);
      }
      return annotation;
    }
  }

  async function removeLocal(id) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (error) {
      const local = readLocal().filter((item) => item.id !== id);
      if (writeLocal(local)) mode = "localstorage";
      else {
        mode = "memory";
        memory.delete(id);
      }
    }
  }

  async function getAll(pageKey) {
    return getAllLocal(pageKey);
  }

  async function put(annotation) {
    return putLocal(annotation);
  }

  async function remove(id) {
    return removeLocal(id);
  }

  window.AnnotationStore = {
    getAll,
    put,
    remove,
    getMode: () => mode
  };
})();
