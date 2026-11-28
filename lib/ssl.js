'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const crypto = require('crypto');

const { host, files: fileNames, times } = require('./constants');
const { isLoopbackAddress } = require('./request-trust');

let mkcert;

function certificateIsExpiring(pem, renewBefore){
    try {
        const expiration = new Date(new crypto.X509Certificate(pem).validTo).getTime();
        return isNaN(expiration) || (expiration - Date.now()) < (renewBefore || times.certRenewBeforeExpiration);
    }
    catch(e){
        return true;
    }
}

// Names and addresses the generated certificate is valid for: loopback always, and the names and addresses of this
// machine when the server is reachable from the network (so other devices of the LAN can use HTTPS too).
function certificateDomains(networkExposedTo){
    const domains = [host.localhost, host.localhostIP, host.localhostIPv6];
    if(isLoopbackAddress(networkExposedTo)){
        if(networkExposedTo !== host.localhost && networkExposedTo !== host.localhostIP && networkExposedTo !== host.localhostIPv6){
            domains.push(networkExposedTo);
        }
        return Array.from(new Set(domains));
    }

    const hostname = os.hostname().toLowerCase();
    if(/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(hostname)){ domains.push(hostname, hostname + '.local'); }

    if(networkExposedTo !== '::' && networkExposedTo !== '0.0.0.0'){
        domains.push(networkExposedTo);
    }
    else {
        for(const addresses of Object.values(os.networkInterfaces())){
            for(const address of addresses || []){
                // Link-local IPv6 addresses need a zone index: they cannot be used in a URL nor in a certificate.
                if(!address.internal && !/^fe80:/i.test(address.address)){ domains.push(address.address); }
            }
        }
    }

    return Array.from(new Set(domains));
}

function certificateCovers(pem, domains){
    try {
        const certificate = new crypto.X509Certificate(pem);
        return domains.every(function(domain){
            return net.isIP(domain) ? !!certificate.checkIP(domain) : !!certificate.checkHost(domain);
        });
    }
    catch(e){
        return false;
    }
}

// The local CA (and its key) is kept and reused: renewing the server certificate must not invalidate the "ca.crt"
// that the user already trusted in the OS/browser. A new CA is only created when it is missing, invalid or expiring.
async function loadReusableCA(files, caPath, caKeyPath){
    const caCert = await files.readFile(caPath, true);
    const caKey = await files.readFile(caKeyPath, true);
    if(!caCert || !caKey){ return null; }

    try {
        const certificate = new crypto.X509Certificate(caCert);
        if(!certificate.ca || !certificate.checkPrivateKey(crypto.createPrivateKey(caKey))){ return null; }
    }
    catch(e){
        return null;
    }

    return certificateIsExpiring(caCert, times.certCARenewBeforeExpiration) ? null : { cert: caCert, key: caKey };
}

// Generates the self signed certificate (and the local CA when needed). Returns { key, cert } or undefined on errors.
async function ensureCertificatesAndCA(ctx, Console, files, force){
    if(!mkcert){ mkcert = require('mkcert'); }

    const crtPath = path.join(ctx.certsFolder, fileNames.cert);
    const keyPath = path.join(ctx.certsFolder, fileNames.certKey);
    const caPath = path.join(ctx.certsFolder, fileNames.certCA);
    const caKeyPath = path.join(ctx.certsFolder, fileNames.certCAKey);

    try {
        if(!force && await files.fileExists(keyPath) && await files.fileExists(crtPath)){
            const existingCert = await files.readFile(crtPath, true);
            const existingKey = await files.readFile(keyPath, true);
            if(existingCert && existingKey){
                await fs.promises.chmod(keyPath, 0o600).catch(function(){});
                Console.info('SSL certificates already exist. Skipping generation.');
                return;
            }
        }

        Console.info('Generating SSL certificates...');

        if(!await files.fileExists(ctx.certsFolder)){
            await files.createFolder(ctx.certsFolder, { recursive: true, mode: 0o700 });
        }
        // The private keys of this folder must never be committed by mistake.
        await files.writeFile(path.join(ctx.certsFolder, '.gitignore'), '*\n', true);

        Console.info('Deleting previous cert and key files.');
        await files.deleteFile(crtPath, true);
        await files.deleteFile(keyPath, true);

        let CA = await loadReusableCA(files, caPath, caKeyPath);
        if(CA){
            Console.info('Reusing the local CA:', caPath);
        }
        else {
            const previousCA = await files.fileExists(caPath);
            CA = await mkcert.createCA({
                organization: 'DX Server',
                countryCode: 'US',
                state: 'Local',
                locality: 'Local',
                validity: 365 * 3
            });

            await files.writeFile(caKeyPath, CA.key, false, { mode: 0o600 });
            await files.writeFile(caPath, CA.cert);

            Console.info('Local CA created (it is NOT installed in the system trust store).');
            if(previousCA){
                Console.warn('A NEW local CA was created (the previous one was missing its key, invalid or expiring): trust the new "' + fileNames.certCA + '" again in your OS/browser.');
            }
        }

        const domains = certificateDomains(ctx.networkExposedTo);
        const cert = await mkcert.createCert({
            domains: domains,
            validity: 365,
            ca: CA
        });

        Console.info('Certificate for "' + domains.join('", "') + '" generated.');

        await files.writeFile(crtPath, cert.cert);
        await files.writeFile(keyPath, cert.key, false, { mode: 0o600 });

        Console.log('Self signed SSL certificates generated.');
        Console.log('Cert path:', crtPath);
        Console.log('Key path:', keyPath);
        Console.log('CA path (trust this file in your OS/browser to remove the security warning):', caPath);

        return { key: cert.key, cert: cert.cert };
    }
    catch(e){
        Console.error('Error generating or installing SSL certificates with MKCERT:', e);
        return;
    }
}

// Certificate and key of the HTTPS server: the custom ones ("--cert"/"--key"), or the self signed ones (generated or
// renewed when needed). The process exits when they cannot be used.
async function loadServerCertificates(ctx, Console, files){
    const customCertificates = !!(ctx.serverSSLCert && ctx.serverSSLKey);
    const generatedCertPath = path.join(ctx.certsFolder, fileNames.cert);
    const generatedKeyPath = path.join(ctx.certsFolder, fileNames.certKey);

    let certFile = await files.readFile(customCertificates ? ctx.serverSSLCert : generatedCertPath, true);
    let certKey = await files.readFile(customCertificates ? ctx.serverSSLKey : generatedKeyPath, true);
    // Existing generated keys are tightened too; a custom key belongs to the deployment and is not changed.
    if(!customCertificates && certKey){ await fs.promises.chmod(generatedKeyPath, 0o600).catch(function(){}); }

    if(!certFile || !certKey){
        if(customCertificates){
            Console.error('Error trying to use your SSL certificates: cannot read the certificate files.');
            process.exit(1);
        }

        Console.info('SSL mode is ON but certificates were not found on:');
        Console.info('- Cert file expected path:', generatedCertPath);
        Console.info('- Key file expected path:', generatedKeyPath);
        certFile = '';
        certKey = '';
    }

    const renewCertificates = !customCertificates && !!certFile && (certificateIsExpiring(certFile) || !certificateCovers(certFile, certificateDomains(ctx.networkExposedTo)));
    if(renewCertificates){
        Console.warn('The self signed SSL certificate is expired, about to expire or not valid for the current names/addresses of this machine.');
    }

    if(!certFile || !certKey || renewCertificates){
        Console.info('Trying to create self signed certificates:');
        const certificates = await ensureCertificatesAndCA(ctx, Console, files, renewCertificates);
        if(!certificates){
            Console.error('Error trying to create/use self signed certificates.');
            process.exit(1);
        }
        certFile = certificates.cert;
        certKey = certificates.key;
    }

    return { cert: certFile, key: certKey };
}

module.exports = {
    certificateIsExpiring,
    certificateDomains,
    certificateCovers,
    ensureCertificatesAndCA,
    loadServerCertificates
};
