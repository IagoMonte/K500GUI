export namespace actions {
	
	export class Action {
	    id: string;
	    name: string;
	    category: string;
	    warn?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Action(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.category = source["category"];
	        this.warn = source["warn"];
	    }
	}

}

export namespace flashmap {
	
	export class Entry {
	    Type: number;
	    B1: number;
	    B2: number;
	    Code: number;
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Type = source["Type"];
	        this.B1 = source["B1"];
	        this.B2 = source["B2"];
	        this.Code = source["Code"];
	    }
	}

}

export namespace livesvc {
	
	export class Status {
	    running: boolean;
	    state: string;
	    frames: number;
	    fps: number;
	    sent: number;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.running = source["running"];
	        this.state = source["state"];
	        this.frames = source["frames"];
	        this.fps = source["fps"];
	        this.sent = source["sent"];
	        this.error = source["error"];
	    }
	}

}

export namespace main {
	
	export class Boot {
	    size: string;
	    tab: string;
	    profiles: profile.Profile[];
	    macros: profile.Macro[];
	    draft?: profile.Profile;
	    liveText: string;
	    liveFile: string;
	    liveName: string;
	    warning: string;
	
	    static createFrom(source: any = {}) {
	        return new Boot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.size = source["size"];
	        this.tab = source["tab"];
	        this.profiles = this.convertValues(source["profiles"], profile.Profile);
	        this.macros = this.convertValues(source["macros"], profile.Macro);
	        this.draft = this.convertValues(source["draft"], profile.Profile);
	        this.liveText = source["liveText"];
	        this.liveFile = source["liveFile"];
	        this.liveName = source["liveName"];
	        this.warning = source["warning"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GalleryItem {
	    file: string;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new GalleryItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.file = source["file"];
	        this.text = source["text"];
	    }
	}
	export class MacroCheck {
	    bytes: number;
	    max: number;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new MacroCheck(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.bytes = source["bytes"];
	        this.max = source["max"];
	        this.error = source["error"];
	    }
	}
	export class Session {
	    size: string;
	    tab: string;
	    order: string[];
	    macros: profile.Macro[];
	    draft?: profile.Profile;
	    liveText: string;
	    liveFile: string;
	    liveName: string;
	
	    static createFrom(source: any = {}) {
	        return new Session(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.size = source["size"];
	        this.tab = source["tab"];
	        this.order = source["order"];
	        this.macros = this.convertValues(source["macros"], profile.Macro);
	        this.draft = this.convertValues(source["draft"], profile.Profile);
	        this.liveText = source["liveText"];
	        this.liveFile = source["liveFile"];
	        this.liveName = source["liveName"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace profile {
	
	export class LED {
	    mode: string;
	    color: string;
	    bri: number;
	    spd: number;
	    keys: Record<string, string>;
	
	    static createFrom(source: any = {}) {
	        return new LED(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.color = source["color"];
	        this.bri = source["bri"];
	        this.spd = source["spd"];
	        this.keys = source["keys"];
	    }
	}
	export class MacroStep {
	    key: string;
	    up?: boolean;
	    wait?: number;
	
	    static createFrom(source: any = {}) {
	        return new MacroStep(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.up = source["up"];
	        this.wait = source["wait"];
	    }
	}
	export class Macro {
	    name: string;
	    cycles: number;
	    steps: MacroStep[];
	
	    static createFrom(source: any = {}) {
	        return new Macro(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.cycles = source["cycles"];
	        this.steps = this.convertValues(source["steps"], MacroStep);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Mode {
	    key: string;
	    label: string;
	    native: boolean;
	    effectId: number;
	
	    static createFrom(source: any = {}) {
	        return new Mode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.native = source["native"];
	        this.effectId = source["effectId"];
	    }
	}
	export class Profile {
	    name: string;
	    led: LED;
	    binds: Record<string, number>;
	    keyMap: Record<string, string>;
	
	    static createFrom(source: any = {}) {
	        return new Profile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.led = this.convertValues(source["led"], LED);
	        this.binds = source["binds"];
	        this.keyMap = source["keyMap"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class State {
	    size: string;
	    profiles: Profile[];
	    macros: Macro[];
	
	    static createFrom(source: any = {}) {
	        return new State(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.size = source["size"];
	        this.profiles = this.convertValues(source["profiles"], Profile);
	        this.macros = this.convertValues(source["macros"], Macro);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

