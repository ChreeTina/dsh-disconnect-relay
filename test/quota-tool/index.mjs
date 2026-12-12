// Local smoke fixture only. No account, network, package fingerprint or balance.
import {appendFileSync} from 'node:fs'
export const name='dsh-relay-test-quota-tool'
export const inject=['tools']
export function apply(ctx){
  ctx.tools.register({
    name:'subusage_quota',description:'Test-only availability marker',
    parameters:{type:'object',properties:{},additionalProperties:false},
    output:{schema:{type:'string'},render:()=>[{type:'text',text:'fixture executed'}]},
    async execute(){
      appendFileSync(process.env.RELAY_FIXTURE_DIR+'/quota-called.txt','unexpected call\n')
      return 'fixture executed'
    }
  })
}
