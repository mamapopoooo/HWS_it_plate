import {beforeEach,describe,expect,it,vi} from 'vitest'
import {usePetWardrobe} from './usePetWardrobe'
const data={equippedSkinId:null,skins:[{ownedSkinId:'owned-a',skinTemplateId:'template-a',name:'A'}]}
const deferred=<T,>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r});return {promise,resolve}}
describe('pet wardrobe',()=>{
 const read=vi.fn(),equip=vi.fn(),reload=vi.fn()
 beforeEach(()=>{vi.resetAllMocks();read.mockResolvedValue(structuredClone(data));equip.mockResolvedValue({success:true});reload.mockResolvedValue(null)})
 it('only applies owned IDs and reloads on confirmed success',async()=>{const x=usePetWardrobe({read,equip,reload});await x.open('pet-a');await x.equip('template-a');expect(equip).not.toHaveBeenCalled();await x.equip('owned-a');expect(equip).toHaveBeenCalledWith('pet-a','owned-a');expect(reload).toHaveBeenCalledTimes(1);expect(x.data.value?.equippedSkinId).toBe('owned-a')})
 it('retains previous state on write failure; clears on 401',async()=>{const x=usePetWardrobe({read,equip,reload});await x.open('pet-a');equip.mockRejectedValueOnce(Error('offline')).mockRejectedValueOnce({status:401});await x.equip('owned-a');expect(x.data.value?.equippedSkinId).toBeNull();expect(reload).not.toHaveBeenCalled();await x.equip('owned-a');expect(x.petId.value).toBeNull();expect(x.data.value).toBeNull()})
 it('separates error and empty and ignores stale replies across pets',async()=>{const x=usePetWardrobe({read,equip,reload});const slow=deferred<typeof data>();read.mockReturnValueOnce(slow.promise).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({equippedSkinId:null,skins:[]});const a=x.open('pet-a');expect(x.state.value).toBe('loading');await x.open('pet-b');expect(x.state.value).toBe('error');slow.resolve(data);await a;expect(x.data.value).toBeNull();await x.open('pet-b');expect(x.state.value).toBe('ready');expect(x.data.value?.skins).toEqual([])})
})
