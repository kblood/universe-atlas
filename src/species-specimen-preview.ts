/** One isolated inspector renderer. Never joins the planet renderer, allocates
 * residents, runs animation, resolves URLs, or selects a representation. */
import {AmbientLight,Color,DirectionalLight,PerspectiveCamera,Scene,WebGLRenderer} from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {SpeciesGlbObjectLoader,type SpeciesGlbObject} from './species-glb-object.ts';
import type {SpecimenCandidate} from './species-biological-package.ts';

export class SpeciesSpecimenPreview {
  private request=0;
  private release:(()=>void)|null=null;
  private loader=new SpeciesGlbObjectLoader();
  /** Invalidates parse callbacks and immediately releases the old GPU context. */
  dispose():void {this.request++;this.release?.();this.release=null;this.loader.dispose();}
  show(host:HTMLElement,candidate:Pick<SpecimenCandidate,'representation'|'bytes'>,isCurrent:()=>boolean=()=>true):void {
    this.dispose();const request=this.request;
    const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Checking the selected illustrative specimen GLB…';host.replaceChildren(status);
    const active=()=>request===this.request&&host.isConnected&&isCurrent();
    let object:SpeciesGlbObject|null=null,renderer:WebGLRenderer|null=null,controls:OrbitControls|null=null,resize:ResizeObserver|null=null,detached:MutationObserver|null=null,retired=false;
    const cleanup=()=>{if(retired)return;retired=true;resize?.disconnect();detached?.disconnect();controls?.dispose();object?.dispose();if(request===this.request)this.loader.dispose();if(renderer){renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();renderer=null;}};
    this.release=cleanup;
    const live=()=>!retired&&active();
    // Observe departure during image decode/GLB parse as well as after mount.
    detached=new MutationObserver(()=>{if(!active())cleanup();});detached.observe(document.documentElement,{childList:true,subtree:true});
    // The reusable loader serializes parse work and disposes late resources.
    void (async()=>{
      try{
        object=await this.loader.load(candidate,live);
        if(!object||!live()){cleanup();return;}
        const {group:model,center,extent,profile}=object;
        // Centering belongs only to this isolated inspector. The shared loader
        // returns the authored origin unchanged for explicit placement callers.
        model.position.sub(center);model.updateMatrixWorld(true);
        const scene=new Scene();scene.background=new Color('#101c28');scene.add(model,new AmbientLight(0xffffff,2));
        const light=new DirectionalLight(0xffffff,3);light.position.set(2,3,4);scene.add(light);
        const camera=new PerspectiveCamera(40,1,Math.max(extent/1000,1e-8),extent*20);camera.position.set(extent*.8,extent*.35,extent*1.9);camera.lookAt(0,0,0);
        renderer=new WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
        if(profile.images.some(image=>image.width>renderer!.capabilities.maxTextureSize||image.height>renderer!.capabilities.maxTextureSize))throw new TypeError('Embedded image exceeds this device texture limit; resizing is not substituted');
        const canvas=renderer.domElement;canvas.setAttribute('aria-label','Illustrative specimen, static authored pose; no planet placement or population meaning');canvas.className='species-specimen-canvas';
        host.append(canvas);controls=new OrbitControls(camera,canvas);controls.enableDamping=false;controls.minDistance=extent*.15;controls.maxDistance=extent*8;controls.target.set(0,0,0);
        const render=()=>{if(!active()){cleanup();return;}if(renderer)renderer.render(scene,camera);};
        controls.addEventListener('change',render);
        const fit=()=>{if(!active()){cleanup();return;}if(!renderer)return;const width=Math.max(1,Math.min(720,Math.round(host.clientWidth||320))),height=300;renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();render();};
        resize=new ResizeObserver(fit);resize.observe(host);
        canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();if(active())status.textContent='Specimen graphics context lost. Select Preview again to retry.';cleanup();},{once:true});
        status.textContent=`Illustrative specimen · static authored pose. Profile ${profile.version}. Drag to orbit; scroll to inspect. This is a representation, with no resident, population or planet placement meaning.`;fit();
      }catch(error){cleanup();if(active())status.textContent=`Preview rejected: ${error instanceof Error?error.message:String(error)}`;}
    })();
  }
}
