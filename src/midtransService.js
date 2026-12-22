// src/midtransService.js
import { supabase } from './supabaseClient';
import { getEdgeFunctionErrorMessage } from './notifications';

export async function loadMidtransSnap() {
  const environment = import.meta.env.VITE_MIDTRANS_ENV;
  const clientKey = import.meta.env.VITE_MIDTRANS_CLIENT_KEY;

  if (environment !== 'sandbox' && environment !== 'production') {
    throw new Error('VITE_MIDTRANS_ENV harus diisi dengan sandbox atau production.');
  }
  if (!clientKey) {
    throw new Error('VITE_MIDTRANS_CLIENT_KEY belum dikonfigurasi.');
  }
  if (window.snap) return;

  const scriptUrl =
    environment === 'production'
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js';
  let script = document.getElementById('midtrans-script');

  if (script) {
    if (script.src !== scriptUrl || script.dataset.clientKey !== clientKey) {
      throw new Error('Konfigurasi Midtrans yang sudah dimuat berbeda. Muat ulang halaman.');
    }
    if (script.dataset.loaded === 'true') {
      throw new Error('Script Midtrans termuat tetapi Snap tidak tersedia.');
    }
  } else {
    script = document.createElement('script');
    script.id = 'midtrans-script';
    script.src = scriptUrl;
    script.dataset.clientKey = clientKey;
    script.setAttribute('data-client-key', clientKey);
  }

  await new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeoutId);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
    const onLoad = () => {
      script.dataset.loaded = 'true';
      cleanup();
      if (window.snap) {
        resolve();
      } else {
        reject(new Error('Script Midtrans dimuat tetapi Snap tidak tersedia.'));
      }
    };
    const onError = () => {
      cleanup();
      script.remove();
      reject(new Error('Gagal memuat script pembayaran Midtrans.'));
    };
    const timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error('Waktu tunggu pemuatan Midtrans habis.'));
    }, 15000);

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    if (!script.isConnected) document.body.appendChild(script);
  });
}

export async function createMidtransTransaction(payload) {
  try {
    // Memanggil Supabase Edge Function untuk menghindari CORS & menyembunyikan Server Key
    const { data, error } = await supabase.functions.invoke('create-midtrans-transaction', {
      body: payload
    });

    if (error) {
      throw new Error((await getEdgeFunctionErrorMessage(error)) || error.message);
    }
    if (data.error) throw new Error(data.error);

    return data; // Mengembalikan token snap
  } catch (error) {
    console.error('Midtrans API Error:', error);
    throw error;
  }
}