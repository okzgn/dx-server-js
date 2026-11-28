'use strict';

// Clients (IPs) that navigated to the server, with their number of attempts to reach an unavailable entry point.
// It has a limit, but it never rejects a client: when it is full, the least recently seen client is forgotten (except the
// ones that "isProtected" keeps, e.g. clients with an open live-reload stream, unless all of them are protected).
// It is a Map: keys sent by the client (like "__proto__") are plain keys.
class ClientRegistry {
    constructor(limit, isProtected){
        this.limit = Math.max(1, limit || 1);
        this.isProtected = isProtected || function(){ return false; };
        this.clients = new Map();
    }

    has(ip){
        return this.clients.has(ip);
    }

    get size(){
        return this.clients.size;
    }

    attempts(ip){
        return this.clients.get(ip) || 0;
    }

    // Registers the client (or marks it as the most recently seen). Returns the forgotten client, or null.
    touch(ip){
        if(this.clients.has(ip)){
            const attempts = this.clients.get(ip);
            this.clients.delete(ip);
            this.clients.set(ip, attempts);
            return null;
        }

        let forgotten = null;
        if(this.clients.size >= this.limit){
            for(const client of this.clients.keys()){
                if(!this.isProtected(client)){
                    forgotten = client;
                    break;
                }
            }
            if(forgotten === null){ forgotten = this.clients.keys().next().value; }
            this.clients.delete(forgotten);
        }

        this.clients.set(ip, 0);
        return forgotten;
    }

    addAttempt(ip){
        if(this.clients.has(ip)){ this.clients.set(ip, this.clients.get(ip) + 1); }
    }
}

module.exports = {
    ClientRegistry
};
